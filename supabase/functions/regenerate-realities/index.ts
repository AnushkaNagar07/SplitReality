import { callGeminiJson, corsHeaders, getSupabaseAdmin, jsonResponse, ownerMatches, resolveActor } from '../_shared/common.ts';

const ACCENTS = ['blush', 'powder', 'mint', 'periwinkle'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = getSupabaseAdmin();
    const actor = await resolveActor(req, admin);
    if (!actor.userId && !actor.guestToken) return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);

    const { sessionId } = await req.json();
    const { data: session } = await admin.from('sessions').select('*').eq('id', sessionId).maybeSingle();
    if (!session) return jsonResponse({ error: 'Session not found.', code: 'NOT_FOUND' }, 404);
    if (!ownerMatches(session, actor)) return jsonResponse({ error: 'Forbidden', code: 'FORBIDDEN' }, 403);

    const { data: existing } = await admin.from('realities').select('*').eq('session_id', sessionId);
    const nextVersion = (existing ?? []).reduce((m: number, r: { generation_version: number }) => Math.max(m, r.generation_version), 0) + 1;
    const avoid = (existing ?? []).map((r: { title: string }) => r.title).join(', ');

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
          content: 'You are the SplitReality Divergence Engine. Generate 4 completely new, non-overlapping alternate realities.',
        },
        {
          role: 'user',
          content: `Original prompt: "${session.original_prompt}". Avoid repeating these titles/angles: ${avoid}.`,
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
      },
      0.95
    );

    const { data: newRealities } = await admin
      .from('realities')
      .insert(
        aiData.realities.slice(0, 4).map((r, i) => ({
          session_id: sessionId,
          reality_number: i + 1,
          title: r.title,
          description: r.short_description,
          narrative_direction: r.narrative_direction,
          opening_scene: r.opening_scene,
          accent_theme: ACCENTS[i % ACCENTS.length],
          generation_version: nextVersion,
        }))
      )
      .select('*');

    const { data: allRealities } = await admin
      .from('realities')
      .select('*')
      .eq('session_id', sessionId)
      .order('generation_version', { ascending: false })
      .order('reality_number', { ascending: true });

    return jsonResponse({ session, newRealities, allRealities }, 201);
  } catch (err) {
    return jsonResponse({ error: (err as Error).message, code: 'INTERNAL_ERROR' }, 500);
  }
});
