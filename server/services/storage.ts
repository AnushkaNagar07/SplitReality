import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ConversationBundle,
  ConversationRecord,
  GeneratedRealityPayload,
  MessageRecord,
  PastelAccent,
  RealityRecord,
  SavedRealityItem,
  SessionRecord,
} from '../../shared/types.js';
import type { RequestActor } from '../middleware/auth.js';
import { getSupabaseAdmin } from '../middleware/auth.js';
import { isSupabaseConfigured } from '../config/env.js';

export class StorageError extends Error {
  constructor(
    message: string,
    public readonly code: 'NOT_FOUND' | 'FORBIDDEN' | 'SUPABASE_NOT_CONFIGURED' | 'INTERNAL_ERROR',
    public readonly statusCode: number = 500
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

interface LocalDbState {
  sessions: SessionRecord[];
  realities: RealityRecord[];
  conversations: ConversationRecord[];
  messages: MessageRecord[];
  saved_realities: Array<{ id: string; guest_token: string; reality_id: string; created_at: string }>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_DB_PATH = path.join(DATA_DIR, 'guest-store.json');

let writeLock: Promise<void> = Promise.resolve();

async function readLocalDb(): Promise<LocalDbState> {
  try {
    const raw = await fs.readFile(LOCAL_DB_PATH, 'utf8');
    return JSON.parse(raw) as LocalDbState;
  } catch {
    return {
      sessions: [],
      realities: [],
      conversations: [],
      messages: [],
      saved_realities: [],
    };
  }
}

async function mutateLocalDb<T>(mutator: (db: LocalDbState) => T | Promise<T>): Promise<T> {
  let result!: T;
  const run = async () => {
    const db = await readLocalDb();
    result = await mutator(db);
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(LOCAL_DB_PATH, JSON.stringify(db, null, 2), 'utf8');
  };
  writeLock = writeLock.then(run, run);
  await writeLock;
  return result;
}

function ownerMatches(
  session: { user_id: string | null; guest_token?: string | null },
  actor: RequestActor
): boolean {
  if (actor.userId && session.user_id === actor.userId) return true;
  if (actor.guestToken && session.guest_token && session.guest_token === actor.guestToken) {
    return true;
  }
  return false;
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function createSessionWithRealities(
  actor: RequestActor,
  originalPrompt: string,
  generated: Array<GeneratedRealityPayload & { accent_theme: PastelAccent }>
): Promise<{ session: SessionRecord; realities: RealityRecord[] }> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const { data: sessionRow, error: sErr } = await admin
      .from('sessions')
      .insert({
        user_id: actor.userId,
        guest_token: actor.userId ? null : actor.guestToken,
        original_prompt: originalPrompt,
      })
      .select('*')
      .single();

    if (sErr || !sessionRow) {
      throw new StorageError(sErr?.message || 'Failed to create session', 'INTERNAL_ERROR', 500);
    }

    const toInsert = generated.map((g, idx) => ({
      session_id: sessionRow.id,
      reality_number: idx + 1,
      title: g.title,
      description: g.short_description,
      narrative_direction: g.narrative_direction,
      opening_scene: g.opening_scene,
      accent_theme: g.accent_theme,
      generation_version: 1,
    }));

    const { data: realityRows, error: rErr } = await admin
      .from('realities')
      .insert(toInsert)
      .select('*');

    if (rErr || !realityRows) {
      throw new StorageError(rErr?.message || 'Failed to persist realities', 'INTERNAL_ERROR', 500);
    }

    return {
      session: sessionRow as SessionRecord,
      realities: (realityRows as RealityRecord[]).sort((a, b) => a.reality_number - b.reality_number),
    };
  }

  // Local guest store when Supabase is not configured yet
  if (actor.userId) {
    throw new StorageError('Supabase is not configured.', 'SUPABASE_NOT_CONFIGURED', 503);
  }
  return mutateLocalDb((db) => {
    const ts = nowIso();
    const session: SessionRecord = {
      id: crypto.randomUUID(),
      user_id: null,
      guest_token: actor.guestToken,
      original_prompt: originalPrompt,
      created_at: ts,
      updated_at: ts,
    };
    db.sessions.push(session);

    const realities: RealityRecord[] = generated.map((g, idx) => ({
      id: crypto.randomUUID(),
      session_id: session.id,
      reality_number: idx + 1,
      title: g.title,
      description: g.short_description,
      narrative_direction: g.narrative_direction,
      opening_scene: g.opening_scene,
      accent_theme: g.accent_theme,
      generation_version: 1,
      created_at: ts,
    }));
    db.realities.push(...realities);
    return { session, realities };
  });
}

export async function getSessionWithRealities(
  actor: RequestActor,
  sessionId: string
): Promise<{ session: SessionRecord; realities: RealityRecord[] }> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const { data: sessionRow, error: sErr } = await admin
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();

    if (sErr) throw new StorageError(sErr.message, 'INTERNAL_ERROR', 500);
    if (!sessionRow) throw new StorageError('Session not found.', 'NOT_FOUND', 404);
    if (!ownerMatches(sessionRow, actor)) {
      throw new StorageError('You do not have access to this reality session.', 'FORBIDDEN', 403);
    }

    const { data: realitiesRows, error: rErr } = await admin
      .from('realities')
      .select('*')
      .eq('session_id', sessionId)
      .order('generation_version', { ascending: false })
      .order('reality_number', { ascending: true });

    if (rErr) throw new StorageError(rErr.message, 'INTERNAL_ERROR', 500);
    const realityIds = (realitiesRows ?? []).map((r) => r.id);

    let savedSet = new Set<string>();
    const activeConvMap = new Map<string, string>();

    if (realityIds.length > 0) {
      let savedQuery = admin.from('saved_realities').select('reality_id').in('reality_id', realityIds);
      savedQuery = actor.userId
        ? savedQuery.eq('user_id', actor.userId)
        : savedQuery.eq('guest_token', actor.guestToken!);
      const { data: savedRows, error: savedErr } = await savedQuery;
      if (savedErr) throw new StorageError(savedErr.message, 'INTERNAL_ERROR', 500);
      savedSet = new Set((savedRows ?? []).map((s) => s.reality_id as string));

      const { data: convRows, error: convErr } = await admin
        .from('conversations')
        .select('id, reality_id, created_at')
        .in('reality_id', realityIds)
        .is('parent_conversation_id', null)
        .order('created_at', { ascending: false });

      if (convErr) throw new StorageError(convErr.message, 'INTERNAL_ERROR', 500);
      for (const c of convRows ?? []) {
        if (!activeConvMap.has(c.reality_id)) {
          activeConvMap.set(c.reality_id, c.id);
        }
      }
    }

    const enriched: RealityRecord[] = (realitiesRows ?? []).map((r) => ({
      ...(r as RealityRecord),
      is_saved: savedSet.has(r.id),
      active_conversation_id: activeConvMap.get(r.id) ?? null,
    }));

    return { session: sessionRow as SessionRecord, realities: enriched };
  }

  const db = await readLocalDb();
  const session = db.sessions.find((s) => s.id === sessionId);
  if (!session) throw new StorageError('Session not found.', 'NOT_FOUND', 404);
  if (!ownerMatches(session, actor)) {
    throw new StorageError('You do not have access to this reality session.', 'FORBIDDEN', 403);
  }
  const savedIds = new Set(
    db.saved_realities.filter((s) => s.guest_token === actor.guestToken).map((s) => s.reality_id)
  );
  const realities = db.realities
    .filter((r) => r.session_id === sessionId)
    .sort((a, b) => b.generation_version - a.generation_version || a.reality_number - b.reality_number)
    .map((r) => {
      const conv = db.conversations
        .filter((c) => c.reality_id === r.id && !c.parent_conversation_id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return {
        ...r,
        is_saved: savedIds.has(r.id),
        active_conversation_id: conv?.id ?? null,
      };
    });
  return { session, realities };
}

export async function appendRealitiesVersion(
  actor: RequestActor,
  sessionId: string,
  generated: Array<GeneratedRealityPayload & { accent_theme: PastelAccent }>
): Promise<{ session: SessionRecord; newRealities: RealityRecord[]; allRealities: RealityRecord[] }> {
  const { session, realities: existing } = await getSessionWithRealities(actor, sessionId);
  const nextVersion = existing.reduce((max, r) => Math.max(max, r.generation_version), 0) + 1;

  const admin = getSupabaseAdmin();
  if (admin) {
    const toInsert = generated.map((g, idx) => ({
      session_id: session.id,
      reality_number: idx + 1,
      title: g.title,
      description: g.short_description,
      narrative_direction: g.narrative_direction,
      opening_scene: g.opening_scene,
      accent_theme: g.accent_theme,
      generation_version: nextVersion,
    }));

    const { data: inserted, error: iErr } = await admin.from('realities').insert(toInsert).select('*');
    if (iErr || !inserted) {
      throw new StorageError(iErr?.message || 'Failed to save regenerated realities', 'INTERNAL_ERROR', 500);
    }

    await admin.from('sessions').update({ updated_at: nowIso() }).eq('id', session.id);
    const updated = await getSessionWithRealities(actor, sessionId);
    return {
      session: updated.session,
      newRealities: (inserted as RealityRecord[]).sort((a, b) => a.reality_number - b.reality_number),
      allRealities: updated.realities,
    };
  }

  return mutateLocalDb((db) => {
    const ts = nowIso();
    const newRealities: RealityRecord[] = generated.map((g, idx) => ({
      id: crypto.randomUUID(),
      session_id: session.id,
      reality_number: idx + 1,
      title: g.title,
      description: g.short_description,
      narrative_direction: g.narrative_direction,
      opening_scene: g.opening_scene,
      accent_theme: g.accent_theme,
      generation_version: nextVersion,
      created_at: ts,
    }));
    db.realities.push(...newRealities);
    const targetSession = db.sessions.find((s) => s.id === session.id);
    if (targetSession) targetSession.updated_at = ts;

    const allRealities = db.realities
      .filter((r) => r.session_id === session.id)
      .sort((a, b) => b.generation_version - a.generation_version || a.reality_number - b.reality_number);

    return { session: targetSession || session, newRealities, allRealities };
  });
}

async function fetchRealityAndSession(actor: RequestActor, realityId: string): Promise<{
  reality: RealityRecord;
  session: SessionRecord;
}> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const { data: rRow, error: rErr } = await admin
      .from('realities')
      .select('*')
      .eq('id', realityId)
      .maybeSingle();
    if (rErr) throw new StorageError(rErr.message, 'INTERNAL_ERROR', 500);
    if (!rRow) throw new StorageError('Reality not found.', 'NOT_FOUND', 404);

    const { data: sRow, error: sErr } = await admin
      .from('sessions')
      .select('*')
      .eq('id', rRow.session_id)
      .maybeSingle();
    if (sErr) throw new StorageError(sErr.message, 'INTERNAL_ERROR', 500);
    if (!sRow || !ownerMatches(sRow, actor)) {
      throw new StorageError('You do not have access to this reality.', 'FORBIDDEN', 403);
    }
    return { reality: rRow as RealityRecord, session: sRow as SessionRecord };
  }

  const db = await readLocalDb();
  const reality = db.realities.find((r) => r.id === realityId);
  if (!reality) throw new StorageError('Reality not found.', 'NOT_FOUND', 404);
  const session = db.sessions.find((s) => s.id === reality.session_id);
  if (!session || !ownerMatches(session, actor)) {
    throw new StorageError('You do not have access to this reality.', 'FORBIDDEN', 403);
  }
  return { reality, session };
}

export async function getOrCreateInitialConversation(
  actor: RequestActor,
  realityId: string
): Promise<ConversationBundle> {
  const { reality } = await fetchRealityAndSession(actor, realityId);
  const admin = getSupabaseAdmin();

  if (admin) {
    const { data: existing, error: existingErr } = await admin
      .from('conversations')
      .select('*')
      .eq('reality_id', realityId)
      .is('parent_conversation_id', null)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingErr) throw new StorageError(existingErr.message, 'INTERNAL_ERROR', 500);
    if (existing) {
      return getConversationBundle(actor, existing.id);
    }

    const { data: created, error: cErr } = await admin
      .from('conversations')
      .insert({
        reality_id: realityId,
        version_number: 1,
        story_summary: reality.description,
        status: 'active',
      })
      .select('*')
      .single();

    if (cErr || !created) {
      throw new StorageError(cErr?.message || 'Failed to initialize conversation', 'INTERNAL_ERROR', 500);
    }

    const { error: mErr } = await admin.from('messages').insert({
      conversation_id: created.id,
      role: 'assistant',
      content: reality.opening_scene,
      sequence_number: 1,
    });
    if (mErr) throw new StorageError(mErr.message, 'INTERNAL_ERROR', 500);

    return getConversationBundle(actor, created.id);
  }

  const createdId = await mutateLocalDb((db) => {
    const existing = db.conversations
      .filter((c) => c.reality_id === realityId && !c.parent_conversation_id)
      .sort((a, b) => b.version_number - a.version_number)[0];
    if (existing) return existing.id;

    const ts = nowIso();
    const conv: ConversationRecord = {
      id: crypto.randomUUID(),
      reality_id: realityId,
      parent_conversation_id: null,
      branch_point_message_id: null,
      branch_label: null,
      version_number: 1,
      story_summary: reality.description,
      status: 'active',
      created_at: ts,
      updated_at: ts,
    };
    db.conversations.push(conv);
    db.messages.push({
      id: crypto.randomUUID(),
      conversation_id: conv.id,
      role: 'assistant',
      content: reality.opening_scene,
      sequence_number: 1,
      created_at: ts,
    });
    return conv.id;
  });

  return getConversationBundle(actor, createdId);
}

export async function getConversationBundle(
  actor: RequestActor,
  conversationId: string
): Promise<ConversationBundle> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const { data: conv, error: cErr } = await admin
      .from('conversations')
      .select('*')
      .eq('id', conversationId)
      .maybeSingle();

    if (cErr) throw new StorageError(cErr.message, 'INTERNAL_ERROR', 500);
    if (!conv) throw new StorageError('Conversation not found.', 'NOT_FOUND', 404);

    const { reality, session } = await fetchRealityAndSession(actor, conv.reality_id);

    let savedQuery = admin.from('saved_realities').select('id').eq('reality_id', reality.id);
    savedQuery = actor.userId
      ? savedQuery.eq('user_id', actor.userId)
      : savedQuery.eq('guest_token', actor.guestToken!);
    const { data: savedRow, error: savedErr } = await savedQuery.maybeSingle();
    if (savedErr) throw new StorageError(savedErr.message, 'INTERNAL_ERROR', 500);

    const [messagesResult, branchesResult, siblingsResult, parentResult] = await Promise.all([
        admin
          .from('messages')
          .select('*')
          .eq('conversation_id', conversationId)
          .order('sequence_number', { ascending: true }),
        admin
          .from('conversations')
          .select('*')
          .eq('parent_conversation_id', conversationId)
          .order('created_at', { ascending: true }),
        admin
          .from('conversations')
          .select('*')
          .eq('reality_id', reality.id)
          .is('parent_conversation_id', null)
          .order('version_number', { ascending: true }),
        conv.parent_conversation_id
          ? admin.from('conversations').select('*').eq('id', conv.parent_conversation_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

    const queryResults = [messagesResult, branchesResult, siblingsResult, parentResult];
    const failedQuery = queryResults.find((result) => result.error);
    if (failedQuery?.error) throw new StorageError(failedQuery.error.message, 'INTERNAL_ERROR', 500);

    return {
      conversation: conv as ConversationRecord,
      reality: { ...reality, is_saved: Boolean(savedRow) },
      session,
      messages: (messagesResult.data ?? []) as MessageRecord[],
      branches: (branchesResult.data ?? []) as ConversationRecord[],
      sibling_versions: (siblingsResult.data ?? []) as ConversationRecord[],
      parent_conversation: (parentResult.data as ConversationRecord | null) ?? null,
    };
  }

  const db = await readLocalDb();
  const conv = db.conversations.find((c) => c.id === conversationId);
  if (!conv) throw new StorageError('Conversation not found.', 'NOT_FOUND', 404);
  const { reality, session } = await fetchRealityAndSession(actor, conv.reality_id);
  const isSaved = db.saved_realities.some(
    (s) => s.guest_token === actor.guestToken && s.reality_id === reality.id
  );
  const messages = db.messages
    .filter((m) => m.conversation_id === conversationId)
    .sort((a, b) => a.sequence_number - b.sequence_number);
  const branches = db.conversations
    .filter((c) => c.parent_conversation_id === conversationId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const sibling_versions = db.conversations
    .filter((c) => c.reality_id === reality.id && !c.parent_conversation_id)
    .sort((a, b) => a.version_number - b.version_number);
  const parent_conversation = conv.parent_conversation_id
    ? db.conversations.find((c) => c.id === conv.parent_conversation_id) ?? null
    : null;

  return {
    conversation: conv,
    reality: { ...reality, is_saved: isSaved },
    session,
    messages,
    branches,
    sibling_versions,
    parent_conversation,
  };
}

export async function appendMessagesAndSummary(params: {
  conversationId: string;
  userContent: string;
  assistantContent: string;
  updatedSummary: string;
  nextSequenceStart: number;
  sessionId: string;
}): Promise<{ userMessage: MessageRecord; assistantMessage: MessageRecord }> {
  const admin = getSupabaseAdmin();
  if (admin) {
    const { data: inserted, error } = await admin
      .from('messages')
      .insert([
        {
          conversation_id: params.conversationId,
          role: 'user',
          content: params.userContent,
          sequence_number: params.nextSequenceStart,
        },
        {
          conversation_id: params.conversationId,
          role: 'assistant',
          content: params.assistantContent,
          sequence_number: params.nextSequenceStart + 1,
        },
      ])
      .select('*');

    if (error || !inserted || inserted.length < 2) {
      throw new StorageError(error?.message || 'Failed to save messages', 'INTERNAL_ERROR', 500);
    }

    const { error: conversationUpdateError } = await admin
      .from('conversations')
      .update({ story_summary: params.updatedSummary, updated_at: nowIso() })
      .eq('id', params.conversationId);
    if (conversationUpdateError) {
      throw new StorageError(conversationUpdateError.message, 'INTERNAL_ERROR', 500);
    }

    const { error: sessionUpdateError } = await admin
      .from('sessions')
      .update({ updated_at: nowIso() })
      .eq('id', params.sessionId);
    if (sessionUpdateError) throw new StorageError(sessionUpdateError.message, 'INTERNAL_ERROR', 500);

    const sorted = (inserted as MessageRecord[]).sort((a, b) => a.sequence_number - b.sequence_number);
    return { userMessage: sorted[0], assistantMessage: sorted[1] };
  }

  return mutateLocalDb((db) => {
    const ts = nowIso();
    const userMessage: MessageRecord = {
      id: crypto.randomUUID(),
      conversation_id: params.conversationId,
      role: 'user',
      content: params.userContent,
      sequence_number: params.nextSequenceStart,
      created_at: ts,
    };
    const assistantMessage: MessageRecord = {
      id: crypto.randomUUID(),
      conversation_id: params.conversationId,
      role: 'assistant',
      content: params.assistantContent,
      sequence_number: params.nextSequenceStart + 1,
      created_at: ts,
    };
    db.messages.push(userMessage, assistantMessage);

    const conv = db.conversations.find((c) => c.id === params.conversationId);
    if (conv) {
      conv.story_summary = params.updatedSummary;
      conv.updated_at = ts;
    }
    const session = db.sessions.find((s) => s.id === params.sessionId);
    if (session) session.updated_at = ts;

    return { userMessage, assistantMessage };
  });
}

export async function createRegeneratedConversation(params: {
  actor: RequestActor;
  realityId: string;
  openingText: string;
}): Promise<ConversationBundle> {
  const { reality } = await fetchRealityAndSession(params.actor, params.realityId);
  const admin = getSupabaseAdmin();

  if (admin) {
    const { data: existing, error: existingError } = await admin
      .from('conversations')
      .select('version_number')
      .eq('reality_id', params.realityId)
      .is('parent_conversation_id', null)
      .order('version_number', { ascending: false })
      .limit(1);

    if (existingError) throw new StorageError(existingError.message, 'INTERNAL_ERROR', 500);
    const nextVersion = ((existing?.[0]?.version_number as number | undefined) ?? 0) + 1;

    const { data: created, error: cErr } = await admin
      .from('conversations')
      .insert({
        reality_id: params.realityId,
        version_number: nextVersion,
        story_summary: reality.description,
        status: 'active',
      })
      .select('*')
      .single();

    if (cErr || !created) {
      throw new StorageError(cErr?.message || 'Failed to create regenerated story', 'INTERNAL_ERROR', 500);
    }

    const { error: messageError } = await admin.from('messages').insert({
      conversation_id: created.id,
      role: 'assistant',
      content: params.openingText,
      sequence_number: 1,
    });
    if (messageError) throw new StorageError(messageError.message, 'INTERNAL_ERROR', 500);

    return getConversationBundle(params.actor, created.id);
  }

  const createdId = await mutateLocalDb((db) => {
    const nextVersion =
      db.conversations
        .filter((c) => c.reality_id === params.realityId && !c.parent_conversation_id)
        .reduce((max, c) => Math.max(max, c.version_number), 0) + 1;

    const ts = nowIso();
    const conv: ConversationRecord = {
      id: crypto.randomUUID(),
      reality_id: params.realityId,
      parent_conversation_id: null,
      branch_point_message_id: null,
      branch_label: null,
      version_number: nextVersion,
      story_summary: reality.description,
      status: 'active',
      created_at: ts,
      updated_at: ts,
    };
    db.conversations.push(conv);
    db.messages.push({
      id: crypto.randomUUID(),
      conversation_id: conv.id,
      role: 'assistant',
      content: params.openingText,
      sequence_number: 1,
      created_at: ts,
    });
    return conv.id;
  });

  return getConversationBundle(params.actor, createdId);
}

export async function createBranchConversation(params: {
  actor: RequestActor;
  parentBundle: ConversationBundle;
  branchPointMessageId: string;
  branchPrompt: string;
  assistantReply: string;
  updatedSummary: string;
}): Promise<ConversationBundle> {
  const { parentBundle, branchPointMessageId, branchPrompt, assistantReply, updatedSummary } = params;
  const idx = parentBundle.messages.findIndex((m) => m.id === branchPointMessageId);
  const prefixMessages = idx >= 0 ? parentBundle.messages.slice(0, idx + 1) : parentBundle.messages;

  const branchLabel = branchPrompt.length > 64 ? `${branchPrompt.slice(0, 61)}...` : branchPrompt;
  const admin = getSupabaseAdmin();

  if (admin) {
    const { data: created, error: cErr } = await admin
      .from('conversations')
      .insert({
        reality_id: parentBundle.reality.id,
        parent_conversation_id: parentBundle.conversation.id,
        branch_point_message_id: branchPointMessageId,
        branch_label: branchLabel,
        version_number: parentBundle.conversation.version_number,
        story_summary: updatedSummary,
        status: 'active',
      })
      .select('*')
      .single();

    if (cErr || !created) {
      throw new StorageError(cErr?.message || 'Failed to create branch', 'INTERNAL_ERROR', 500);
    }

    const copied = prefixMessages.map((m, i) => ({
      conversation_id: created.id,
      role: m.role,
      content: m.content,
      sequence_number: i + 1,
    }));

    copied.push(
      {
        conversation_id: created.id,
        role: 'user',
        content: branchPrompt,
        sequence_number: copied.length + 1,
      },
      {
        conversation_id: created.id,
        role: 'assistant',
        content: assistantReply,
        sequence_number: copied.length + 2,
      }
    );

    const { error: mErr } = await admin.from('messages').insert(copied);
    if (mErr) throw new StorageError(mErr.message, 'INTERNAL_ERROR', 500);

    return getConversationBundle(params.actor, created.id);
  }

  const createdId = await mutateLocalDb((db) => {
    const ts = nowIso();
    const conv: ConversationRecord = {
      id: crypto.randomUUID(),
      reality_id: parentBundle.reality.id,
      parent_conversation_id: parentBundle.conversation.id,
      branch_point_message_id: branchPointMessageId,
      branch_label: branchLabel,
      version_number: parentBundle.conversation.version_number,
      story_summary: updatedSummary,
      status: 'active',
      created_at: ts,
      updated_at: ts,
    };
    db.conversations.push(conv);

    prefixMessages.forEach((m, i) => {
      db.messages.push({
        id: crypto.randomUUID(),
        conversation_id: conv.id,
        role: m.role,
        content: m.content,
        sequence_number: i + 1,
        created_at: m.created_at,
      });
    });

    db.messages.push(
      {
        id: crypto.randomUUID(),
        conversation_id: conv.id,
        role: 'user',
        content: branchPrompt,
        sequence_number: prefixMessages.length + 1,
        created_at: ts,
      },
      {
        id: crypto.randomUUID(),
        conversation_id: conv.id,
        role: 'assistant',
        content: assistantReply,
        sequence_number: prefixMessages.length + 2,
        created_at: ts,
      }
    );
    return conv.id;
  });

  return getConversationBundle(params.actor, createdId);
}

export async function saveReality(actor: RequestActor, realityId: string): Promise<{ saved: boolean }> {
  await fetchRealityAndSession(actor, realityId);
  const admin = getSupabaseAdmin();

  if (admin) {
    let q = admin.from('saved_realities').select('id').eq('reality_id', realityId);
    q = actor.userId ? q.eq('user_id', actor.userId) : q.eq('guest_token', actor.guestToken!);
    const { data: existing, error: existingError } = await q.maybeSingle();
    if (existingError) throw new StorageError(existingError.message, 'INTERNAL_ERROR', 500);

    if (!existing) {
      const { error } = await admin.from('saved_realities').insert({
        user_id: actor.userId,
        guest_token: actor.userId ? null : actor.guestToken,
        reality_id: realityId,
      });
      if (error) throw new StorageError(error.message, 'INTERNAL_ERROR', 500);
    }
    return { saved: true };
  }

  return mutateLocalDb((db) => {
    const exists = db.saved_realities.some(
      (s) => s.guest_token === actor.guestToken && s.reality_id === realityId
    );
    if (!exists) {
      db.saved_realities.push({
        id: crypto.randomUUID(),
        guest_token: actor.guestToken!,
        reality_id: realityId,
        created_at: nowIso(),
      });
    }
    return { saved: true };
  });
}

export async function deleteSavedOrSession(
  actor: RequestActor,
  params: { realityId?: string; sessionId?: string }
): Promise<void> {
  const admin = getSupabaseAdmin();

  if (params.sessionId) {
    await getSessionWithRealities(actor, params.sessionId);
    if (admin) {
      const { error } = await admin.from('sessions').delete().eq('id', params.sessionId);
      if (error) throw new StorageError(error.message, 'INTERNAL_ERROR', 500);
      return;
    }
    await mutateLocalDb((db) => {
      const realityIds = new Set(
        db.realities.filter((r) => r.session_id === params.sessionId).map((r) => r.id)
      );
      const convIds = new Set(
        db.conversations.filter((c) => realityIds.has(c.reality_id)).map((c) => c.id)
      );
      db.messages = db.messages.filter((m) => !convIds.has(m.conversation_id));
      db.conversations = db.conversations.filter((c) => !realityIds.has(c.reality_id));
      db.saved_realities = db.saved_realities.filter((s) => !realityIds.has(s.reality_id));
      db.realities = db.realities.filter((r) => r.session_id !== params.sessionId);
      db.sessions = db.sessions.filter((s) => s.id !== params.sessionId);
    });
    return;
  }

  if (params.realityId) {
    await fetchRealityAndSession(actor, params.realityId);
    if (admin) {
      let q = admin.from('saved_realities').delete().eq('reality_id', params.realityId);
      q = actor.userId ? q.eq('user_id', actor.userId) : q.eq('guest_token', actor.guestToken!);
      const { error } = await q;
      if (error) throw new StorageError(error.message, 'INTERNAL_ERROR', 500);
      return;
    }
    await mutateLocalDb((db) => {
      db.saved_realities = db.saved_realities.filter(
        (s) => !(s.guest_token === actor.guestToken && s.reality_id === params.realityId)
      );
    });
  }
}

export interface HistoryBundle {
  sessions: Array<
    Omit<SessionRecord, 'realities'> & {
      realities: Array<
        RealityRecord & {
          conversations: ConversationRecord[];
        }
      >;
    }
  >;
  savedRealities: SavedRealityItem[];
}

function buildSavedItems(
  savedRows: Array<{ id: string; reality_id: string; created_at: string }>,
  realityList: RealityRecord[],
  sessionMap: Map<string, SessionRecord>,
  convByReality: Map<string, ConversationRecord[]>
): SavedRealityItem[] {
  return savedRows.flatMap((sv): SavedRealityItem[] => {
    const r = realityList.find((item) => item.id === sv.reality_id);
    if (!r) return [];
    const s = sessionMap.get(r.session_id);
    if (!s) return [];
    const convs = convByReality.get(r.id) ?? [];
    return [
      {
        saved_id: sv.id,
        saved_at: sv.created_at,
        reality: { ...r, is_saved: true },
        session: s,
        latest_conversation: convs[0] ?? null,
      },
    ];
  });
}

export async function listHistoryForActor(actor: RequestActor): Promise<HistoryBundle> {
  const admin = getSupabaseAdmin();
  if (admin) {
    let sQuery = admin.from('sessions').select('*').order('updated_at', { ascending: false }).limit(60);
    sQuery = actor.userId
      ? sQuery.eq('user_id', actor.userId)
      : sQuery.eq('guest_token', actor.guestToken!);

    const { data: sessions, error: sErr } = await sQuery;
    if (sErr) throw new StorageError(sErr.message, 'INTERNAL_ERROR', 500);

    const sessionList = (sessions ?? []) as SessionRecord[];
    if (sessionList.length === 0) {
      return { sessions: [], savedRealities: [] };
    }

    const sessionIds = sessionList.map((s) => s.id);
    const { data: realities, error: realitiesError } = await admin
      .from('realities')
      .select('*')
      .in('session_id', sessionIds)
      .order('generation_version', { ascending: false })
      .order('reality_number', { ascending: true });
    if (realitiesError) throw new StorageError(realitiesError.message, 'INTERNAL_ERROR', 500);

    const realityList = (realities ?? []) as RealityRecord[];
    const realityIds = realityList.map((r) => r.id);

    let conversations: ConversationRecord[] = [];
    let savedRows: Array<{ id: string; reality_id: string; created_at: string }> = [];

    if (realityIds.length > 0) {
      const [conversationsResult, savedResult] = await Promise.all([
        admin
          .from('conversations')
          .select('*')
          .in('reality_id', realityIds)
          .order('created_at', { ascending: false }),
        (actor.userId
          ? admin.from('saved_realities').select('id, reality_id, created_at').eq('user_id', actor.userId)
          : admin
              .from('saved_realities')
              .select('id, reality_id, created_at')
              .eq('guest_token', actor.guestToken!)
        ).in('reality_id', realityIds),
      ]);
      if (conversationsResult.error) {
        throw new StorageError(conversationsResult.error.message, 'INTERNAL_ERROR', 500);
      }
      if (savedResult.error) throw new StorageError(savedResult.error.message, 'INTERNAL_ERROR', 500);
      conversations = (conversationsResult.data ?? []) as ConversationRecord[];
      savedRows = (savedResult.data ?? []) as Array<{ id: string; reality_id: string; created_at: string }>;
    }

    const savedMap = new Map(savedRows.map((s) => [s.reality_id, s]));
    const convByReality = new Map<string, ConversationRecord[]>();
    for (const c of conversations) {
      const arr = convByReality.get(c.reality_id) ?? [];
      arr.push(c);
      convByReality.set(c.reality_id, arr);
    }

    const sessionMap = new Map(sessionList.map((s) => [s.id, s]));

    const enrichedSessions = sessionList.map((s) => ({
      ...s,
      realities: realityList
        .filter((r) => r.session_id === s.id)
        .map((r) => ({
          ...r,
          is_saved: savedMap.has(r.id),
          conversations: convByReality.get(r.id) ?? [],
        })),
    }));

    const savedRealities = buildSavedItems(savedRows, realityList, sessionMap, convByReality);

    return { sessions: enrichedSessions, savedRealities };
  }

  const db = await readLocalDb();
  const sessions = db.sessions
    .filter((s) => ownerMatches(s, actor))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  const savedRows = db.saved_realities.filter((s) => s.guest_token === actor.guestToken);
  const savedSet = new Set(savedRows.map((s) => s.reality_id));
  const convByReality = new Map<string, ConversationRecord[]>();
  for (const c of db.conversations) {
    const arr = convByReality.get(c.reality_id) ?? [];
    arr.push(c);
    convByReality.set(c.reality_id, arr);
  }
  for (const arr of convByReality.values()) {
    arr.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  const enrichedSessions = sessions.map((s) => ({
    ...s,
    realities: db.realities
      .filter((r) => r.session_id === s.id)
      .sort((a, b) => b.generation_version - a.generation_version || a.reality_number - b.reality_number)
      .map((r) => ({
        ...r,
        is_saved: savedSet.has(r.id),
        conversations: convByReality.get(r.id) ?? [],
      })),
  }));

  const sessionMap = new Map(sessions.map((s) => [s.id, s]));
  const savedRealities = buildSavedItems(savedRows, db.realities, sessionMap, convByReality);

  return { sessions: enrichedSessions, savedRealities };
}

export async function claimGuestExploration(
  userId: string,
  guestToken: string
): Promise<{ claimedSessions: number; claimedSaved: number }> {
  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new StorageError('Supabase is not configured.', 'SUPABASE_NOT_CONFIGURED', 503);
  }

  // 1. Claim guest sessions directly in Supabase (if guest was exploring while Supabase was configured)
  const { data: claimedRows, error: cErr } = await admin
    .from('sessions')
    .update({ user_id: userId, guest_token: null })
    .eq('guest_token', guestToken)
    .is('user_id', null)
    .select('id');

  if (cErr) throw new StorageError(cErr.message, 'INTERNAL_ERROR', 500);

  const { data: savedRows, error: sErr } = await admin
    .from('saved_realities')
    .update({ user_id: userId, guest_token: null })
    .eq('guest_token', guestToken)
    .is('user_id', null)
    .select('id');

  if (sErr) throw new StorageError(sErr.message, 'INTERNAL_ERROR', 500);

  return {
    claimedSessions: claimedRows?.length ?? 0,
    claimedSaved: savedRows?.length ?? 0,
  };
}

export function getStorageMode(): 'supabase' | 'local-guest' {
  return isSupabaseConfigured() ? 'supabase' : 'local-guest';
}
