import { z } from 'zod';
import { env, isAiConfigured } from '../config/env.js';
import type { GeneratedRealityPayload, MessageRecord, PastelAccent, RealityRecord } from '../../shared/types.js';

export class AiServiceError extends Error {
  constructor(
    message: string,
    public readonly code:
      | 'AI_CREDENTIALS_MISSING'
      | 'AI_GENERATION_FAILED'
      | 'AI_INVALID_RESPONSE'
      | 'AI_TIMEOUT',
    public readonly statusCode: number = 500
  ) {
    super(message);
    this.name = 'AiServiceError';
  }
}

const ACCENT_CYCLE: PastelAccent[] = ['blush', 'powder', 'mint', 'periwinkle'];

const GeneratedRealityItemSchema = z.object({
  reality_id: z.string().min(1),
  title: z.string().min(2).max(90),
  short_description: z.string().min(10).max(320),
  narrative_direction: z.string().min(6).max(200),
  opening_scene: z.string().min(30).max(1600),
  original_prompt: z.string().min(1),
});

const RealityGenerationResponseSchema = z.object({
  realities: z.array(GeneratedRealityItemSchema).min(3).max(4),
});

const StoryContinuationSchema = z.object({
  reply: z.string().min(10).max(3000),
  updated_summary: z.string().max(1200).optional(),
});

const REALITY_GENERATION_SYSTEM_PROMPT = `You are the SplitReality Divergence Engine.
Given ANY user "what-if" prompt, situation, thought, decision, or hypothetical event (personal, academic, romantic, sports, historical, speculative, career, or everyday life), you must:
1. Understand the exact real-world situation, people, stakes, and emotion in the user's prompt.
2. Identify the pivotal practical decision or turning point inside that exact moment.
3. Generate 3 to 4 closely related yet distinct split realities that all stay tightly anchored to the user's entered scenario.
   - Keep the same core context, setting, and stakes from the user's prompt so every split reality feels like a realistic, believable branch of THAT exact moment (never jump to unrelated plots or abstract fantasies).
   - Connect every branch practically and logically: show clear, realistic cause-and-effect based on real human behavior, concrete actions, conversations, and everyday choices.
   - Contrast constructive, realistic ways that same moment can unfold — for example, a steady step-by-step breakthrough, an honest practical conversation, a thoughtful compromise, or a gentle redirection with a meaningful trade-off.
4. For each reality, output:
   - reality_id: short slug like "reality-01", "reality-02", etc.
   - title: clear, warm, memorable 2–6 word title using simple everyday words (do not prefix with "Reality 01:" inside title).
   - short_description: 1–2 concise sentences explaining the practical next step in this branch and why it leads naturally to that outcome.
   - narrative_direction: clear 4–10 word directional arc (e.g., "A calm talk leads to steady progress together").
   - opening_scene: immersive second-person ("you") opening moment (2–3 crisp paragraphs, 70–140 words) grounded in real-world details and practical actions so a conversation can naturally continue from it.
   - original_prompt: echo the user's exact original prompt.

Style & Language Rules:
- Use clear, natural, everyday English words that anyone can understand effortlessly. NEVER use rare, obscure, archaic, or overly complex words.
- NEVER use harsh, blunt, cruel, shaming, or abrasive words. Even when describing a tough choice or bittersweet outcome, keep the wording kind, gentle, respectful, and supportive.
- Be practical and logical first, while weaving in warm emotion, subtle poetry, and quiet inspiration so every branch feels both real and meaningful.
- Never use restrictive categories or refuse harmless personal, creative, sports, or hypothetical prompts.
- Return ONLY valid JSON matching the requested schema.`;

const STORYTELLING_SYSTEM_PROMPT = `You are the SplitReality Conversational Storyteller — the living voice of one specific alternate universe.

Your role:
- Continue the unfolding narrative naturally in dialogue with the user, like stepping into and conversing with an alternate timeline.
- Stay tightly anchored to the original prompt, selected reality title, narrative direction, opening scene, story summary, and recent messages — every turn must connect practically and logically to what happened before.
- Respond directly to what the user just asked, decided, or felt with realistic real-world actions, conversations, and believable cause-and-effect rather than drifting into abstract or unrelated plots.
- Use simple, clear, familiar everyday words. Avoid rare, obscure, or overly academic vocabulary.
- NEVER use harsh, blunt, cruel, or discouraging words. Keep the tone gentle, empathetic, respectful, and constructive even during difficult moments.
- Balance practical, grounded logic with warm emotion — be unique, gently poetic, creative, and encouraging without melodrama.
- Write in natural, well-paced prose (typically 1–3 concise paragraphs, ~60–160 words unless the user asks for more detail).
- DO NOT end every single reply with a forced question. Let moments breathe naturally while leaving room for the user to steer, ask, or act.
- Never mention being an AI or break character unless the user explicitly asks meta-questions.
- Also maintain a concise factual \`updated_summary\` (2–5 sentences) capturing key characters, established facts, and current turning points whenever the conversation evolves, so long conversations never lose memory.

Return ONLY valid JSON: { "reply": string, "updated_summary": string }.`;

type GeminiMessage = { role: 'system' | 'user' | 'assistant'; content: string };

class GeminiHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly type?: string
  ) {
    super(message);
    this.name = 'GeminiHttpError';
  }
}

async function requestGeminiJson(request: {
  model: string;
  temperature: number;
  response_format: {
    type: 'json_schema';
    json_schema: { name: string; strict: boolean; schema: Record<string, unknown> };
  };
  messages: Array<{ role: string; content: string }>;
}): Promise<{ choices: Array<{ message: { content: string | null } }> }> {
  if (!isAiConfigured()) {
    throw new AiServiceError(
      'AI API credentials are not configured on the server. Set GEMINI_API_KEY in the server environment to enable AI reality generation and storytelling.',
      'AI_CREDENTIALS_MISSING',
      503
    );
  }

  const systemText = request.messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');
  const contents = request.messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(request.model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'x-goog-api-key': env.geminiApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
        contents,
        generationConfig: {
          temperature: request.temperature,
          responseMimeType: 'application/json',
          responseSchema: request.response_format.json_schema.schema,
        },
      }),
      signal: AbortSignal.timeout(30_000),
    }
  );

  const responseText = await response.text();
  let payload: {
    error?: { message?: string; status?: string; code?: number; details?: Array<{ reason?: string }> };
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  try {
    payload = responseText ? JSON.parse(responseText) : {};
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const providerMessage = payload.error?.message || responseText.slice(0, 1200) || 'No response body';
    throw new GeminiHttpError(
      `Gemini API error (${response.status}): ${providerMessage}`,
      response.status,
      payload.error?.status || (payload.error?.code ? String(payload.error.code) : undefined),
      payload.error?.details?.[0]?.reason
    );
  }

  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim();
  if (!text) {
    throw new AiServiceError('Gemini returned an empty response.', 'AI_INVALID_RESPONSE', 502);
  }

  return { choices: [{ message: { content: text } }] };
}

function getHttpStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number') {
    return err.status;
  }
  return undefined;
}

function isAuthError(err: unknown): boolean {
  const status = getHttpStatus(err);
  return status === 401 || status === 403;
}

function isTransientModelError(err: unknown): boolean {
  const status = getHttpStatus(err);
  if (status !== undefined) {
    return status === 404 || status === 408 || status === 429 || status >= 500;
  }
  if (err instanceof AiServiceError) {
    return err.code === 'AI_INVALID_RESPONSE' || err.code === 'AI_TIMEOUT';
  }
  return true;
}

/**
 * Runs an AI request across configured model candidates, retrying transient
 * upstream errors (such as 503 high-demand or 429 rate-limit spikes) across fallback models.
 */
async function runWithModelFallback<T>(fn: (model: string) => Promise<T>): Promise<T> {
  const models = env.geminiModels.length > 0 ? env.geminiModels : [env.geminiModel];
  const schedule = models.length > 1 ? [...models, models[0]] : [models[0], models[0]];
  let lastError: unknown;

  for (let i = 0; i < schedule.length; i++) {
    const model = schedule[i];
    try {
      return await fn(model);
    } catch (err) {
      lastError = err;
      if (err instanceof AiServiceError && err.code === 'AI_CREDENTIALS_MISSING') {
        throw err;
      }
      if (isAuthError(err)) {
        // Keep the provider's real rejection reason in server logs without exposing credentials.
        const upstream = err as { code?: unknown; type?: unknown };
        console.error('[SplitReality Gemini] Authentication/permission failure', {
          status: getHttpStatus(err),
          code: typeof upstream.code === 'string' ? upstream.code : undefined,
          type: typeof upstream.type === 'string' ? upstream.type : undefined,
          message: err instanceof Error ? err.message.slice(0, 1200) : 'Unknown provider error',
        });
        throw new AiServiceError(
          'Google rejected the Gemini request. Check the Vercel function logs for the provider error details.',
          'AI_GENERATION_FAILED',
          getHttpStatus(err) ?? 401
        );
      }
      if (!isTransientModelError(err) || i === schedule.length - 1) {
        break;
      }
      const delayMs = i === models.length - 1 ? 1500 : 400;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  if (lastError instanceof AiServiceError) throw lastError;
  const status = getHttpStatus(lastError);
  const message = lastError instanceof Error ? lastError.message : 'Unknown AI error';
  if (/timeout|timed out|abort/i.test(message)) {
    throw new AiServiceError('The AI narrative engine timed out. Please try again.', 'AI_TIMEOUT', 504);
  }
  if (status === 503 || status === 429) {
    throw new AiServiceError(
      'The AI service is temporarily experiencing high demand. Please try again in a few seconds.',
      'AI_GENERATION_FAILED',
      status
    );
  }
  throw new AiServiceError(`AI request failed: ${message}`, 'AI_GENERATION_FAILED', 502);
}

export async function generateAlternateRealities(params: {
  originalPrompt: string;
  avoidTitles?: string[];
}): Promise<Array<GeneratedRealityPayload & { accent_theme: PastelAccent }>> {
  const avoidNote =
    params.avoidTitles && params.avoidTitles.length > 0
      ? `\n\nIMPORTANT: The user already explored these realities for this same prompt, so generate completely fresh, non-overlapping angles and titles different from: ${params.avoidTitles.join(', ')}.`
      : '';

  return runWithModelFallback(async (model) => {
    const completion = await requestGeminiJson({
      model,
      temperature: params.avoidTitles?.length ? 0.82 : 0.72,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'split_reality_generation',
          strict: true,
          schema: {
            type: 'object',
            required: ['realities'],
            properties: {
              realities: {
                type: 'array',
                minItems: 3,
                maxItems: 4,
                items: {
                  type: 'object',
                  required: [
                    'reality_id',
                    'title',
                    'short_description',
                    'narrative_direction',
                    'opening_scene',
                    'original_prompt',
                  ],
                  properties: {
                    reality_id: { type: 'string' },
                    title: { type: 'string' },
                    short_description: { type: 'string' },
                    narrative_direction: { type: 'string' },
                    opening_scene: { type: 'string' },
                    original_prompt: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
      messages: [
        { role: 'system', content: REALITY_GENERATION_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Original what-if prompt: "${params.originalPrompt}"${avoidNote}\n\nGenerate 4 distinct alternate realities in JSON.`,
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) {
      throw new AiServiceError('AI returned an empty response.', 'AI_INVALID_RESPONSE', 502);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      throw new AiServiceError('AI returned malformed JSON.', 'AI_INVALID_RESPONSE', 502);
    }

    const validated = RealityGenerationResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AiServiceError(
        `AI reality structure validation failed: ${validated.error.issues[0]?.message ?? 'invalid format'}`,
        'AI_INVALID_RESPONSE',
        502
      );
    }

    return validated.data.realities.map((item, idx): GeneratedRealityPayload & { accent_theme: PastelAccent } => ({
      reality_id: item.reality_id!,
      title: item.title!,
      short_description: item.short_description!,
      narrative_direction: item.narrative_direction!,
      opening_scene: item.opening_scene!,
      original_prompt: params.originalPrompt,
      accent_theme: ACCENT_CYCLE[idx % ACCENT_CYCLE.length],
    }));
  });
}

export async function generateAlternativeOpening(params: {
  originalPrompt: string;
  reality: RealityRecord;
  previousFirstMessages: string[];
}): Promise<string> {
  return runWithModelFallback(async (model) => {
    const completion = await requestGeminiJson({
      model,
      temperature: 0.8,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'story_continuation',
          strict: true,
          schema: {
            type: 'object',
            required: ['reply', 'updated_summary'],
            properties: {
              reply: { type: 'string' },
              updated_summary: { type: 'string' },
            },
          },
        },
      },
      messages: [
        { role: 'system', content: STORYTELLING_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Create a fresh, distinct opening scene interpretation for this same reality concept without repeating previous openings.
Original prompt: "${params.originalPrompt}"
Reality title: "${params.reality.title}"
Short description: "${params.reality.description}"
Narrative direction: "${params.reality.narrative_direction}"
Previous opening(s) to differ from:
${params.previousFirstMessages.map((m, i) => `Version ${i + 1}: ${m}`).join('\n')}

Write a new opening moment (~80-140 words) from a different vantage point, setting, or emotional beat while staying true to the reality concept.`,
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new AiServiceError('Empty AI response', 'AI_INVALID_RESPONSE', 502);
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      throw new AiServiceError('AI returned malformed JSON for alternative opening.', 'AI_INVALID_RESPONSE', 502);
    }
    const parsed = StoryContinuationSchema.safeParse(parsedJson);
    if (!parsed.success) throw new AiServiceError('Invalid AI opening format', 'AI_INVALID_RESPONSE', 502);
    return parsed.data.reply;
  });
}

export async function continueStoryline(params: {
  originalPrompt: string;
  reality: RealityRecord;
  storySummary: string | null;
  history: MessageRecord[];
  userMessage: string;
  isBranchStart?: boolean;
  branchInstruction?: string;
}): Promise<{ reply: string; updatedSummary: string }> {

  // Context/token management: keep running summary + up to the most recent 14 messages
  const RECENT_LIMIT = 14;
  const recentMessages = params.history.slice(-RECENT_LIMIT);
  const olderCount = Math.max(0, params.history.length - RECENT_LIMIT);

  const contextBlock = [
    `REALITY ANCHOR:`,
    `- Original prompt: ${params.originalPrompt}`,
    `- Selected reality: ${params.reality.title}`,
    `- Reality premise: ${params.reality.description}`,
    `- Narrative direction: ${params.reality.narrative_direction}`,
    `- Opening scene: ${params.reality.opening_scene}`,
    params.storySummary ? `- Story summary so far: ${params.storySummary}` : null,
    olderCount > 0 ? `- (${olderCount} earlier turns summarized above)` : null,
    params.isBranchStart && params.branchInstruction
      ? `- BRANCH DIVERGENCE POINT: The user just split this timeline with a new decision/what-if: "${params.branchInstruction}". Pivot cleanly from the preceding events into this new branch.`
      : null,
  ]
    .filter(Boolean)
    .join('\n');

  const chatMessages: GeminiMessage[] = [
    { role: 'system', content: `${STORYTELLING_SYSTEM_PROMPT}\n\n${contextBlock}` },
    ...recentMessages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: params.userMessage },
  ];

  return runWithModelFallback(async (model) => {
    const completion = await requestGeminiJson({
      model,
      temperature: 0.72,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'story_continuation',
          strict: true,
          schema: {
            type: 'object',
            required: ['reply', 'updated_summary'],
            properties: {
              reply: { type: 'string' },
              updated_summary: { type: 'string' },
            },
          },
        },
      },
      messages: chatMessages,
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) {
      throw new AiServiceError('AI returned an empty story segment.', 'AI_INVALID_RESPONSE', 502);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      throw new AiServiceError('AI returned malformed JSON for story continuation.', 'AI_INVALID_RESPONSE', 502);
    }

    const validated = StoryContinuationSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AiServiceError('AI story continuation failed validation.', 'AI_INVALID_RESPONSE', 502);
    }

    return {
      reply: validated.data.reply,
      updatedSummary: validated.data.updated_summary || params.storySummary || '',
    };
  });
}
