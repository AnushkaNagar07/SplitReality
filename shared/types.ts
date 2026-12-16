export type PastelAccent =
  | 'blush'
  | 'powder'
  | 'mint'
  | 'periwinkle'
  | 'rose'
  | 'lavender';

export interface GeneratedRealityPayload {
  reality_id: string;
  title: string;
  short_description: string;
  narrative_direction: string;
  opening_scene: string;
  original_prompt: string;
}

export interface RealityRecord {
  id: string;
  session_id: string;
  reality_number: number;
  title: string;
  description: string;
  narrative_direction: string;
  opening_scene: string;
  accent_theme: PastelAccent;
  generation_version: number;
  created_at: string;
  is_saved?: boolean;
  active_conversation_id?: string | null;
}

export interface SessionRecord {
  id: string;
  user_id: string | null;
  guest_token?: string | null;
  original_prompt: string;
  created_at: string;
  updated_at: string;
  realities?: RealityRecord[];
  latest_version?: number;
}

export interface ConversationRecord {
  id: string;
  reality_id: string;
  parent_conversation_id: string | null;
  branch_point_message_id: string | null;
  branch_label: string | null;
  version_number: number;
  story_summary: string | null;
  status: 'active' | 'archived';
  created_at: string;
  updated_at: string;
}

export interface MessageRecord {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  sequence_number: number;
  created_at: string;
}

export interface ConversationBundle {
  conversation: ConversationRecord;
  reality: RealityRecord;
  session: SessionRecord;
  messages: MessageRecord[];
  branches: ConversationRecord[];
  sibling_versions: ConversationRecord[];
  parent_conversation: ConversationRecord | null;
}

export interface SavedRealityItem {
  saved_id: string;
  saved_at: string;
  reality: RealityRecord;
  session: SessionRecord;
  latest_conversation: ConversationRecord | null;
}

export interface HealthStatus {
  ok: boolean;
  aiConfigured: boolean;
  supabaseConfigured: boolean;
  model: string;
  storageMode: 'supabase' | 'local-guest';
}

export interface ApiErrorPayload {
  error: string;
  code:
    | 'VALIDATION_ERROR'
    | 'AI_CREDENTIALS_MISSING'
    | 'AI_GENERATION_FAILED'
    | 'AI_INVALID_RESPONSE'
    | 'AI_TIMEOUT'
    | 'SUPABASE_NOT_CONFIGURED'
    | 'UNAUTHORIZED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'RATE_LIMITED'
    | 'INTERNAL_ERROR';
  details?: string;
}
