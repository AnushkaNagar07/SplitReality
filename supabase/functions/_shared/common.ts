import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-guest-token',
  'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export interface EdgeActor {
  userId: string | null;
  guestToken: string | null;
}

export function getSupabaseAdmin(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !key) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function resolveActor(req: Request, admin: SupabaseClient): Promise<EdgeActor> {
  let userId: string | null = null;
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    const { data, error } = await admin.auth.getUser(token);
    if (!error && data.user) userId = data.user.id;
  }
  const guestRaw = req.headers.get('x-guest-token')?.trim() ?? null;
  const guestToken = guestRaw && /^[a-zA-Z0-9_-]{16,128}$/.test(guestRaw) ? guestRaw : null;
  return { userId, guestToken };
}

export function ownerMatches(
  session: { user_id: string | null; guest_token?: string | null },
  actor: EdgeActor
): boolean {
  if (actor.userId && session.user_id === actor.userId) return true;
  if (actor.guestToken && session.guest_token === actor.guestToken) return true;
  return false;
}

export async function callGeminiJson<T>(messages: Array<{ role: string; content: string }>, schemaName: string, schema: Record<string, unknown>, temperature = 0.85): Promise<T> {
  const apiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
  const model = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
  if (!apiKey) {
    throw Object.assign(new Error('GEMINI_API_KEY is not configured in Edge Function secrets.'), {
      status: 503,
      code: 'AI_CREDENTIALS_MISSING',
    });
  }

  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature,
      messages,
      response_format: {
        type: 'json_schema',
        json_schema: { name: schemaName, strict: true, schema },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty response from Gemini.');
  return JSON.parse(content) as T;
}
