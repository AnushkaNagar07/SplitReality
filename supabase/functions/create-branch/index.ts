import { callGeminiJson, corsHeaders, getSupabaseAdmin, jsonResponse, ownerMatches, resolveActor } from '../_shared/common.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = getSupabaseAdmin();
    const actor = await resolveActor(req, admin);
    if (!actor.userId && !actor.guestToken) return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);

    const { conversationId, branchPointMessageId, branchPrompt } = await req.json();
    const { data: parent } = await admin.from('conversations').select('*').eq('id', conversationId).maybeSingle();
    if (!parent) return jsonResponse({ error: 'Parent conversation not found.', code: 'NOT_FOUND' }, 404);

    const { data: reality } = await admin.from('realities').select('*').eq('id', parent.reality_id).single();
    const { data: session } = await admin.from('sessions').select('*').eq('id', reality.session_id).single();
    if (!ownerMatches(session, actor)) return jsonResponse({ error: 'Forbidden', code: 'FORBIDDEN' }, 403);

    const { data: msgs } = await admin
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('sequence_number', { ascending: true });

    const idx = (msgs ?? []).findIndex((m: { id: string }) => m.id === branchPointMessageId);
    if (idx < 0) return jsonResponse({ error: 'Branch point message not found.', code: 'NOT_FOUND' }, 404);
    const prefix = (msgs ?? []).slice(0, idx + 1);

    const aiData = await callGeminiJson<{ reply: string; updated_summary: string }>(
      [
        {
          role: 'system',
          content: `You are the SplitReality Storyteller. Pivot this timeline into a new branch at the user's decision: "${branchPrompt}".`,
        },
        ...prefix.slice(-12).map((m: { role: string; content: string }) => ({ role: m.role, content: m.content })),
        { role: 'user', content: branchPrompt },
      ],
      'story_continuation',
      {
        type: 'object',
        additionalProperties: false,
        required: ['reply', 'updated_summary'],
        properties: { reply: { type: 'string' }, updated_summary: { type: 'string' } },
      },
      0.85
    );

    const { data: branch } = await admin
      .from('conversations')
      .insert({
        reality_id: reality.id,
        parent_conversation_id: parent.id,
        branch_point_message_id: branchPointMessageId,
        branch_label: String(branchPrompt).slice(0, 64),
        version_number: parent.version_number,
        story_summary: aiData.updated_summary,
        status: 'active',
      })
      .select('*')
      .single();

    const rows = [
      ...prefix.map((m: { role: string; content: string }, i: number) => ({
        conversation_id: branch.id,
        role: m.role,
        content: m.content,
        sequence_number: i + 1,
      })),
      { conversation_id: branch.id, role: 'user', content: branchPrompt, sequence_number: prefix.length + 1 },
      { conversation_id: branch.id, role: 'assistant', content: aiData.reply, sequence_number: prefix.length + 2 },
    ];
    const { data: savedMsgs } = await admin.from('messages').insert(rows).select('*');
    return jsonResponse({ conversation: branch, reality, session, messages: savedMsgs }, 201);
  } catch (err) {
    return jsonResponse({ error: (err as Error).message, code: 'INTERNAL_ERROR' }, 500);
  }
});
