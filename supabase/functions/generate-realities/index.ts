import { callGeminiJson, corsHeaders, getSupabaseAdmin, jsonResponse, resolveActor } from '../_shared/common.ts';

const ACCENTS = ['blush', 'powder', 'mint', 'periwinkle'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = getSupabaseAdmin();
    const actor = await resolveActor(req, admin);
    if (!actor.userId && !actor.guestToken) {
      return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);
    }

    const { prompt } = await req.json();
    const cleanPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    if (cleanPrompt.length < 4 || cleanPrompt.length > 600) {
      return jsonResponse({ error: 'Prompt must be 4-600 characters.', code: 'VALIDATION_ERROR' }, 400);
    }

    const aiData = await callGeminiJson<{
      realities: Array<{
        reality_id: string;
        title: string;
        short_description: string;
        narrative_direction: string;
        opening_scene: string;
        original_prompt: string;
      }>;
    }>(
      [
        {
          role: 'system',
          content:
            'You are the SplitReality Divergence Engine. Generate 3-4 meaningfully distinct alternate realities for any user what-if scenario in JSON.',
        },
        {
          role: 'user',
          content: `Original what-if prompt: "${cleanPrompt}". Generate 4 distinct alternate realities.`,
        },
      ],
      'split_reality_generation',
      {
        type: 'object',
        additionalProperties: false,
        required: ['realities'],
        properties: {
          realities: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['reality_id', 'title', 'short_description', 'narrative_direction', 'opening_scene', 'original_prompt'],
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
      }
    );

    const { data: session, error: sErr } = await admin
      .from('sessions')
      .insert({
        user_id: actor.userId,
        guest_token: actor.userId ? null : actor.guestToken,
        original_prompt: cleanPrompt,
      })
      .select('*')
      .single();
    if (sErr || !session) throw new Error(sErr?.message || 'Failed to create session');

    const { data: realities, error: rErr } = await admin
      .from('realities')
      .insert(
        aiData.realities.slice(0, 4).map((r, i) => ({
          session_id: session.id,
          reality_number: i + 1,
          title: r.title,
          description: r.short_description,
          narrative_direction: r.narrative_direction,
          opening_scene: r.opening_scene,
          accent_theme: ACCENTS[i % ACCENTS.length],
          generation_version: 1,
        }))
      )
      .select('*');
    if (rErr) throw new Error(rErr.message);

    return jsonResponse({ session, realities }, 201);
  } catch (err) {
    const status = (err as { status?: number })?.status || 500;
    const code = (err as { code?: string })?.code || 'INTERNAL_ERROR';
    return jsonResponse({ error: (err as Error).message, code }, status);
  }
});
