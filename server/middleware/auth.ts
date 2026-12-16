import type { Request, Response, NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from '../config/env.js';

export interface RequestActor {
  userId: string | null;
  userEmail: string | null;
  guestToken: string | null;
}

declare global {
  namespace Express {
    interface Request {
      actor: RequestActor;
    }
  }
}

let supabaseAdminClient: SupabaseClient | null = null;
export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseAdminClient;
}

const GUEST_TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,128}$/;

export async function resolveActorMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  let userId: string | null = null;
  let userEmail: string | null = null;

  const authHeader = req.headers.authorization;
  const admin = getSupabaseAdmin();

  if (admin && authHeader?.startsWith('Bearer ')) {
    const jwt = authHeader.slice(7).trim();
    if (jwt.length > 0) {
      try {
        const { data, error } = await admin.auth.getUser(jwt);
        if (!error && data.user) {
          userId = data.user.id;
          userEmail = data.user.email ?? null;
        }
      } catch {
        // Invalid or expired JWT — treat as unauthenticated unless route requires auth
      }
    }
  }

  const rawGuest = req.headers['x-guest-token'];
  const guestHeader = Array.isArray(rawGuest) ? rawGuest[0] : rawGuest;
  const guestToken =
    guestHeader && GUEST_TOKEN_REGEX.test(guestHeader.trim()) ? guestHeader.trim() : null;

  req.actor = { userId, userEmail, guestToken };
  next();
}

export function requireActorIdentity(req: Request, res: Response): RequestActor | null {
  if (!req.actor.userId && !req.actor.guestToken) {
    res.status(401).json({
      error: 'A valid user session or guest exploration token is required.',
      code: 'UNAUTHORIZED',
    });
    return null;
  }
  return req.actor;
}
