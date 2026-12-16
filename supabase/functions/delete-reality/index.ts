import { corsHeaders, getSupabaseAdmin, jsonResponse, ownerMatches, resolveActor } from '../_shared/common.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = getSupabaseAdmin();
    const actor = await resolveActor(req, admin);
    if (!actor.userId && !actor.guestToken) return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);

    const { realityId, sessionId } = await req.json();
    if (sessionId) {
      const { data: session } = await admin.from('sessions').select('*').eq('id', sessionId).maybeSingle();
      if (!session) return jsonResponse({ error: 'Not found', code: 'NOT_FOUND' }, 404);
      if (!ownerMatches(session, actor)) return jsonResponse({ error: 'Forbidden', code: 'FORBIDDEN' }, 403);
      await admin.from('sessions').delete().eq('id', sessionId);
      return jsonResponse({ deleted: true });
    }
    if (realityId) {
      let q = admin.from('saved_realities').delete().eq('reality_id', realityId);
      q = actor.userId ? q.eq('user_id', actor.userId) : q.eq('guest_token', actor.guestToken!);
      await q;
      return jsonResponse({ deleted: true });
    }
    return jsonResponse({ error: 'realityId or sessionId required.', code: 'VALIDATION_ERROR' }, 400);
  } catch (err) {
    return jsonResponse({ error: (err as Error).message, code: 'INTERNAL_ERROR' }, 500);
  }
});
