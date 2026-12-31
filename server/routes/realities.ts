import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import {
  AiServiceError,
  continueStoryline,
  generateAlternateRealities,
  generateAlternativeOpening,
} from '../services/ai.js';
import {
  StorageError,
  appendRealitiesVersion,
  claimGuestExploration,
  createBranchConversation,
  createRegeneratedConversation,
  createSessionWithRealities,
  deleteSavedOrSession,
  getConversationBundle,
  getOrCreateInitialConversation,
  getSessionWithRealities,
  listHistoryForActor,
  saveReality,
} from '../services/storage.js';
import { requireActorIdentity } from '../middleware/auth.js';
import { appendStoryMessagesAtomically } from '../services/atomic-messages.js';

export const realitiesRouter = Router();

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Too many narrative requests in a short time. Please pause for a moment.',
    code: 'RATE_LIMITED',
  },
});

const PromptSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(4, 'Please share a bit more detail (at least 4 characters).')
    .max(600, 'Prompt must be 600 characters or fewer.'),
});

const RegenerateRealitiesSchema = z.object({
  sessionId: z.string().uuid(),
});

const OpenConversationSchema = z.object({
  realityId: z.string().uuid(),
});

const ContinueStorySchema = z.object({
  conversationId: z.string().uuid(),
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message to continue the story.')
    .max(1500, 'Message must be 1500 characters or fewer.'),
});

const RegenerateStorySchema = z.object({
  realityId: z.string().uuid(),
});

const CreateBranchSchema = z.object({
  conversationId: z.string().uuid(),
  branchPointMessageId: z.string().uuid(),
  branchPrompt: z
    .string()
    .trim()
    .min(3, 'Describe the what-if decision for this branch (at least 3 characters).')
    .max(600, 'Branch prompt must be 600 characters or fewer.'),
});

const SaveRealitySchema = z.object({
  realityId: z.string().uuid(),
});

const DeleteRealitySchema = z.object({
  realityId: z.string().uuid().optional(),
  sessionId: z.string().uuid().optional(),
});

function handleRouteError(res: Response, err: unknown): void {
  if (err instanceof AiServiceError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof StorageError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: err.issues[0]?.message || 'Invalid request input.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(500).json({ error: msg, code: 'INTERNAL_ERROR' });
}

// 1. generate-realities
realitiesRouter.post('/generate-realities', aiLimiter, async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;

  try {
    const { prompt } = PromptSchema.parse(req.body);
    const generated = await generateAlternateRealities({ originalPrompt: prompt });
    const saved = await createSessionWithRealities(actor, prompt, generated);
    res.status(201).json(saved);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// 2. continue-story
realitiesRouter.post('/continue-story', aiLimiter, async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;

  try {
    const { conversationId, message } = ContinueStorySchema.parse(req.body);
    const bundle = await getConversationBundle(actor, conversationId);

    const { reply, updatedSummary } = await continueStoryline({
      originalPrompt: bundle.session.original_prompt,
      reality: bundle.reality,
      storySummary: bundle.conversation.story_summary,
      history: bundle.messages,
      userMessage: message,
    });

    const expectedLastSequence = bundle.messages[bundle.messages.length - 1]?.sequence_number ?? -1;
    const saved = await appendStoryMessagesAtomically({
      conversationId: bundle.conversation.id,
      userContent: message,
      assistantContent: reply,
      updatedSummary,
      expectedLastSequence,
      sessionId: bundle.session.id,
    });

    if (saved.conflict) {
      res.status(409).json({
        error: 'This story changed while your reply was being generated. Please refresh the conversation and try again.',
        code: 'CONVERSATION_CHANGED',
      });
      return;
    }

    res.json({
      userMessage: saved.userMessage,
      assistantMessage: saved.assistantMessage,
      storySummary: updatedSummary,
    });
  } catch (err) {
    handleRouteError(res, err);
  }
});

// 3. regenerate-realities
realitiesRouter.post('/regenerate-realities', aiLimiter, async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;

  try {
    const { sessionId } = RegenerateRealitiesSchema.parse(req.body);
    const existing = await getSessionWithRealities(actor, sessionId);
    const avoidTitles = existing.realities.map((r) => r.title);

    const generated = await generateAlternateRealities({
      originalPrompt: existing.session.original_prompt,
      avoidTitles,
    });

    const updated = await appendRealitiesVersion(actor, sessionId, generated);
    res.status(201).json(updated);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// 4. regenerate-story
realitiesRouter.post('/regenerate-story', aiLimiter, async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;

  try {
    const { realityId } = RegenerateStorySchema.parse(req.body);
    const initialBundle = await getOrCreateInitialConversation(actor, realityId);

    const previousOpenings = [initialBundle.reality.opening_scene];
    for (const sibling of initialBundle.sibling_versions) {
      if (sibling.id !== initialBundle.conversation.id) {
        try {
          const b = await getConversationBundle(actor, sibling.id);
          if (b.messages[0]?.content) previousOpenings.push(b.messages[0].content);
        } catch {
          // ignore
        }
      } else if (initialBundle.messages[0]?.content) {
        previousOpenings.push(initialBundle.messages[0].content);
      }
    }

    const newOpening = await generateAlternativeOpening({
      originalPrompt: initialBundle.session.original_prompt,
      reality: initialBundle.reality,
      previousFirstMessages: Array.from(new Set(previousOpenings)),
    });

    const createdBundle = await createRegeneratedConversation({
      actor,
      realityId,
      openingText: newOpening,
    });

    res.status(201).json(createdBundle);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// 5. create-branch
realitiesRouter.post('/create-branch', aiLimiter, async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;

  try {
    const { conversationId, branchPointMessageId, branchPrompt } = CreateBranchSchema.parse(
      req.body
    );
    const parentBundle = await getConversationBundle(actor, conversationId);
    const idx = parentBundle.messages.findIndex((m) => m.id === branchPointMessageId);
    if (idx < 0) {
      res.status(404).json({ error: 'Branch point message not found.', code: 'NOT_FOUND' });
      return;
    }

    const prefixHistory = parentBundle.messages.slice(0, idx + 1);
    const { reply, updatedSummary } = await continueStoryline({
      originalPrompt: parentBundle.session.original_prompt,
      reality: parentBundle.reality,
      storySummary: parentBundle.conversation.story_summary,
      history: prefixHistory,
      userMessage: branchPrompt,
      isBranchStart: true,
      branchInstruction: branchPrompt,
    });

    const branchBundle = await createBranchConversation({
      actor,
      parentBundle,
      branchPointMessageId,
      branchPrompt,
      assistantReply: reply,
      updatedSummary,
    });

    res.status(201).json(branchBundle);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// 6. save-reality
realitiesRouter.post('/save-reality', async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;

  try {
    const { realityId } = SaveRealitySchema.parse(req.body);
    const result = await saveReality(actor, realityId);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});

// 7. delete-reality
async function handleDelete(req: Request, res: Response): Promise<void> {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;

  try {
    const parsed = DeleteRealitySchema.parse(req.body && Object.keys(req.body).length ? req.body : req.query);
    if (!parsed.realityId && !parsed.sessionId) {
      res.status(400).json({
        error: 'Provide realityId or sessionId to delete.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    await deleteSavedOrSession(actor, parsed);
    res.json({ deleted: true });
  } catch (err) {
    handleRouteError(res, err);
  }
}
realitiesRouter.delete('/delete-reality', handleDelete);
realitiesRouter.post('/delete-reality', handleDelete);

// Supporting session/conversation/history endpoints
realitiesRouter.get('/sessions/:sessionId', async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;
  try {
    const data = await getSessionWithRealities(actor, String(req.params.sessionId));
    res.json(data);
  } catch (err) {
    handleRouteError(res, err);
  }
});

realitiesRouter.post('/conversations/open', async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;
  try {
    const { realityId } = OpenConversationSchema.parse(req.body);
    const bundle = await getOrCreateInitialConversation(actor, realityId);
    res.json(bundle);
  } catch (err) {
    handleRouteError(res, err);
  }
});

realitiesRouter.get('/conversations/:conversationId', async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;
  try {
    const bundle = await getConversationBundle(actor, String(req.params.conversationId));
    res.json(bundle);
  } catch (err) {
    handleRouteError(res, err);
  }
});

realitiesRouter.get('/history', async (req: Request, res: Response) => {
  const actor = requireActorIdentity(req, res);
  if (!actor) return;
  try {
    const history = await listHistoryForActor(actor);
    res.json(history);
  } catch (err) {
    handleRouteError(res, err);
  }
});

realitiesRouter.post('/auth/claim-guest', async (req: Request, res: Response) => {
  if (!req.actor.userId || !req.actor.guestToken) {
    res.status(400).json({
      error: 'Both authenticated user session and guest token are required to claim exploration.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }
  try {
    const result = await claimGuestExploration(req.actor.userId, req.actor.guestToken);
    res.json(result);
  } catch (err) {
    handleRouteError(res, err);
  }
});
