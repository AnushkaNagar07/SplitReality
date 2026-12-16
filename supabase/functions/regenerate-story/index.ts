import { callOpenAiJson, corsHeaders, getSupabaseAdmin, jsonResponse, ownerMatches, resolveActor } from '../_shared/common.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = getSupabaseAdmin();
    const actor = await resolveActor(req, admin);
    if (!actor.userId && !actor.guestToken) return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);

    const { realityId } = await req.json();
    const { data: reality } = await admin.from('realities').select('*').eq('id', realityId).maybeSingle();
    if (!reality) return jsonResponse({ error: 'Reality not found.', code: 'NOT_FOUND' }, 404);
    const { data: session } = await admin.from('sessions').select('*').eq('id', reality.session_id).single();
    if (!ownerMatches(session, actor)) return jsonResponse({ error: 'Forbidden', code: 'FORBIDDEN' }, 403);

    const { data: siblings } = await admin
      .from('conversations')
      .select('version_number')
      .eq('reality_id', realityId)
      .is('parent_conversation_id', null)
      .order('version_number', { ascending: false });

    const nextVersion = ((siblings?.[0]?.version_number as number | undefined) ?? 0) + 1;

    const aiData = await callOpenAiJson<{ reply: string; updated_summary: string }>(
      [
        {
          role: 'system',
          content: 'You are the SplitReality Storyteller. Write a fresh opening scene interpretation for the given reality concept without repeating the original opening.',
        },
        {
          role: 'user',
          content: `Prompt: "${session.original_prompt}"\nReality: "${reality.title}" (${reality.description})\nOriginal opening to differ from: ${reality.opening_scene}`,
        },
      ],
      'story_continuation',
      {
        type: 'object',
        additionalProperties: false,
        required: ['reply', 'updated_summary'],
        properties: { reply: { type: 'string' }, updated_summary: { type: 'string' } },
      },
      0.92
    );

    const { data: conv } = await admin
      .from('conversations')
      .insert({ reality_id: realityId, version_number: nextVersion, story_summary: aiData.updated_summary, status: 'active' })
      .select('*')
      .single();

    const { data: msg } = await admin
      .from('messages')
      .insert({ conversation_id: conv.id, role: 'assistant', content: aiData.reply, sequence_number: 1 })
      .select('*')
      .single();

    return jsonResponse({ conversation: conv, reality, session, messages: [msg] }, 201);
  } catch (err) {
    return jsonResponse({ error: (err as Error).message, code: 'INTERNAL_ERROR' }, 500);
  }
});
