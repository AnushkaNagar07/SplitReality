import { corsHeaders, getSupabaseAdmin, jsonResponse, ownerMatches, resolveActor } from '../_shared/common.ts';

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

    await admin.from('saved_realities').insert({
      user_id: actor.userId,
      guest_token: actor.userId ? null : actor.guestToken,
      reality_id: realityId,
    });
    return jsonResponse({ saved: true });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message, code: 'INTERNAL_ERROR' }, 500);
  }
});
