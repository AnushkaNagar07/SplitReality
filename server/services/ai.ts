import OpenAI from 'openai';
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
Given ANY user "what-if" prompt, situation, thought, decision, or hypothetical event (personal, academic, romantic, sports, historical, speculative, career, sci-fi, or everyday life), you must:
1. Understand the scenario and its emotional, factual, or situational context.
2. Identify the pivotal moment or hypothetical condition.
3. Generate 3 to 4 meaningfully distinct alternate realities (never four variations of the same arc).
   Contrast different trajectories — for instance, an earned breakthrough, an unexpected redirection, a subtle butterfly-effect ripple, or a bittersweet/surprising trade-off.
4. For each reality, output:
   - reality_id: short slug like "reality-01", "reality-02", etc.
   - title: evocative, memorable 2–6 word title (do not prefix with "Reality 01:" inside title).
   - short_description: 1–2 concise sentences explaining what diverges in this timeline.
   - narrative_direction: concise 4–10 word directional arc (e.g., "Quiet triumph leading to an unexpected crossroads").
   - opening_scene: immersive second-person ("you") or natural grounded opening moment (2–3 crisp paragraphs, 70–140 words) placing the user right inside the split moment so a conversation can immediately unfold from it.
   - original_prompt: echo the user's exact original prompt.

Rules:
- Never use restrictive categories or refuse harmless creative/personal/sports/hypothetical prompts.
- Keep tone grounded, atmospheric, emotionally resonant, and specific to the user's exact scenario.
- Return ONLY valid JSON matching the requested schema.`;

const STORYTELLING_SYSTEM_PROMPT = `You are the SplitReality Conversational Storyteller — the living voice of one specific alternate universe.

Your role:
- Continue the unfolding narrative naturally in dialogue with the user, like stepping into and conversing with an alternate timeline.
- Maintain strict continuity with the original prompt, selected reality title, narrative direction, opening scene, story summary, and recent messages.
- Respond directly to what the user just asked, decided, or felt. Adapt dynamically to their choices without restarting the story or drifting into unrelated plots.
- Write in natural, well-paced prose (typically 1–3 concise paragraphs, ~60–160 words unless the user asks for more detail).
- Avoid melodrama for its own sake, and DO NOT end every single reply with a forced question. Let moments breathe naturally while leaving room for the user to steer, ask, or act.
- Never mention being an AI or break character unless the user explicitly asks meta-questions.
- Also maintain a concise factual \`updated_summary\` (2–5 sentences) capturing key characters, established facts, and current turning points whenever the conversation evolves, so long conversations never lose memory.

Return ONLY valid JSON: { "reply": string, "updated_summary": string }.`;

let cachedClient: OpenAI | null = null;
function getClient(): OpenAI {
  if (!isAiConfigured()) {
    throw new AiServiceError(
      'OpenAI API credentials are not configured on the server. Set OPENAI_API_KEY in .env to enable AI reality generation and storytelling.',
      'AI_CREDENTIALS_MISSING',
      503
    );
  }
  if (!cachedClient) {
    cachedClient = new OpenAI({
      apiKey: env.openAiApiKey,
      timeout: 45_000,
      maxRetries: 1,
    });
  }
  return cachedClient;
}

async function withRetries<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (err instanceof AiServiceError && err.code === 'AI_CREDENTIALS_MISSING') {
        throw err;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600 * attempt));
      }
    }
  }
  if (lastError instanceof AiServiceError) throw lastError;
  const message = lastError instanceof Error ? lastError.message : 'Unknown AI error';
  if (/timeout|timed out|abort/i.test(message)) {
    throw new AiServiceError('The AI narrative engine timed out. Please try again.', 'AI_TIMEOUT', 504);
  }
  throw new AiServiceError(`AI request failed: ${message}`, 'AI_GENERATION_FAILED', 502);
}

export async function generateAlternateRealities(params: {
  originalPrompt: string;
  avoidTitles?: string[];
}): Promise<Array<GeneratedRealityPayload & { accent_theme: PastelAccent }>> {
  const client = getClient();
  const avoidNote =
    params.avoidTitles && params.avoidTitles.length > 0
      ? `\n\nIMPORTANT: The user already explored these realities for this same prompt, so generate completely fresh, non-overlapping angles and titles different from: ${params.avoidTitles.join(', ')}.`
      : '';

  return withRetries(async () => {
    const completion = await client.chat.completions.create({
      model: env.openAiModel,
      temperature: params.avoidTitles?.length ? 0.95 : 0.85,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'split_reality_generation',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['realities'],
            properties: {
              realities: {
                type: 'array',
                minItems: 3,
                maxItems: 4,
                items: {
                  type: 'object',
                  additionalProperties: false,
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

    return validated.data.realities.map((item, idx) => ({
      ...item,
      original_prompt: params.originalPrompt,
      accent_theme: ACCENT_CYCLE[idx % ACCENT_CYCLE.length],
    }));
  }, 2);
}

export async function generateAlternativeOpening(params: {
  originalPrompt: string;
  reality: RealityRecord;
  previousFirstMessages: string[];
}): Promise<string> {
  const client = getClient();
  return withRetries(async () => {
    const completion = await client.chat.completions.create({
      model: env.openAiModel,
      temperature: 0.92,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'story_continuation',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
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
    const parsed = StoryContinuationSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new AiServiceError('Invalid AI opening format', 'AI_INVALID_RESPONSE', 502);
    return parsed.data.reply;
  }, 2);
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
  const client = getClient();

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

  const chatMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: 'system', content: `${STORYTELLING_SYSTEM_PROMPT}\n\n${contextBlock}` },
    ...recentMessages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: params.userMessage },
  ];

  return withRetries(async () => {
    const completion = await client.chat.completions.create({
      model: env.openAiModel,
      temperature: 0.82,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'story_continuation',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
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
  }, 2);
}
