import type { MessageRecord } from '../../shared/types.js';
import { getSupabaseAdmin } from '../middleware/auth.js';
import { StorageError, appendMessagesAndSummary } from './storage.js';

export type AtomicAppendResult =
  | { conflict: true; currentLastSequence: number }
  | { conflict: false; userMessage: MessageRecord; assistantMessage: MessageRecord };

export async function appendStoryMessagesAtomically(params: {
  conversationId: string;
  userContent: string;
  assistantContent: string;
  updatedSummary: string;
  expectedLastSequence: number;
  sessionId: string;
}): Promise<AtomicAppendResult> {
  const admin = getSupabaseAdmin();

  // Keep the existing local development fallback. Production Supabase writes
  // use the database transaction below.
  if (!admin) {
    const saved = await appendMessagesAndSummary({
      conversationId: params.conversationId,
      userContent: params.userContent,
      assistantContent: params.assistantContent,
      updatedSummary: params.updatedSummary,
      nextSequenceStart: params.expectedLastSequence + 1,
      sessionId: params.sessionId,
    });
    return { conflict: false, ...saved };
  }

  const { data, error } = await admin.rpc('append_story_messages', {
    p_conversation_id: params.conversationId,
    p_expected_last_sequence: params.expectedLastSequence,
    p_user_content: params.userContent,
    p_assistant_content: params.assistantContent,
    p_updated_summary: params.updatedSummary,
  });

  if (error) {
    throw new StorageError(error.message || 'Failed to save story messages.', 'INTERNAL_ERROR', 500);
  }

  const result = data as
    | { conflict: true; current_last_sequence: number }
    | { conflict: false; user_message: MessageRecord; assistant_message: MessageRecord }
    | null;

  if (!result) {
    throw new StorageError('The database returned an empty story-save result.', 'INTERNAL_ERROR', 500);
  }

  if (result.conflict) {
    return { conflict: true, currentLastSequence: result.current_last_sequence };
  }

  if (!result.user_message || !result.assistant_message) {
    throw new StorageError('The database returned an incomplete story-save result.', 'INTERNAL_ERROR', 500);
  }

  return {
    conflict: false,
    userMessage: result.user_message,
    assistantMessage: result.assistant_message,
  };
}
