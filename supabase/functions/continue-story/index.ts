import { callOpenAiJson, corsHeaders, getSupabaseAdmin, jsonResponse, ownerMatches, resolveActor } from '../_shared/common.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = getSupabaseAdmin();
    const actor = await resolveActor(req, admin);
    if (!actor.userId && !actor.guestToken) {
      return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);
    }

    const { conversationId, message } = await req.json();
    const cleanMsg = typeof message === 'string' ? message.trim() : '';
    if (!conversationId || !cleanMsg) {
      return jsonResponse({ error: 'conversationId and message are required.', code: 'VALIDATION_ERROR' }, 400);
    }

    const { data: conv } = await admin.from('conversations').select('*').eq('id', conversationId).maybeSingle();
    if (!conv) return jsonResponse({ error: 'Conversation not found.', code: 'NOT_FOUND' }, 404);

    const { data: reality } = await admin.from('realities').select('*').eq('id', conv.reality_id).single();
    const { data: session } = await admin.from('sessions').select('*').eq('id', reality.session_id).single();
    if (!ownerMatches(session, actor)) return jsonResponse({ error: 'Forbidden', code: 'FORBIDDEN' }, 403);

    const { data: history } = await admin
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('sequence_number', { ascending: true });

    const recent = (history ?? []).slice(-14);
    const aiReply = await callOpenAiJson<{ reply: string; updated_summary: string }>(
      [
        {
          role: 'system',
          content: `You are the SplitReality Conversational Storyteller.
Prompt: ${session.original_prompt}
Reality: ${reality.title} (${reality.description})
Direction: ${reality.narrative_direction}
Summary: ${conv.story_summary || reality.description}
Continue naturally without restarting or forcing questions every turn.`,
        },
        ...recent.map((m: { role: string; content: string }) => ({ role: m.role, content: m.content })),
        { role: 'user', content: cleanMsg },
      ],
      'story_continuation',
      {
        type: 'object',
        additionalProperties: false,
        required: ['reply', 'updated_summary'],
        properties: { reply: { type: 'string' }, updated_summary: { type: 'string' } },
      },
      0.82
    );

    const lastSeq = history?.length ? history[history.length - 1].sequence_number : 0;
    const { data: inserted } = await admin
      .from('messages')
      .insert([
        { conversation_id: conversationId, role: 'user', content: cleanMsg, sequence_number: lastSeq + 1 },
        { conversation_id: conversationId, role: 'assistant', content: aiReply.reply, sequence_number: lastSeq + 2 },
      ])
      .select('*');

    await admin.from('conversations').update({ story_summary: aiReply.updated_summary }).eq('id', conversationId);
    return jsonResponse({ userMessage: inserted?.[0], assistantMessage: inserted?.[1], storySummary: aiReply.updated_summary });
  } catch (err) {
    const status = (err as { status?: number })?.status || 500;
    const code = (err as { code?: string })?.code || 'INTERNAL_ERROR';
    return jsonResponse({ error: (err as Error).message, code }, status);
  }
});
