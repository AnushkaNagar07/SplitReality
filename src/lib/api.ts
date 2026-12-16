import type {
  ApiErrorPayload,
  ConversationBundle,
  HealthStatus,
  MessageRecord,
  RealityRecord,
  SavedRealityItem,
  SessionRecord,
} from '@shared/types';
import { supabase } from './supabase';

const GUEST_STORAGE_KEY = 'splitreality_guest_token';

export function getOrCreateGuestToken(): string {
  let token = localStorage.getItem(GUEST_STORAGE_KEY);
  if (!token || !/^[a-zA-Z0-9_-]{16,128}$/.test(token)) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(GUEST_STORAGE_KEY, token);
  }
  return token;
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly code: ApiErrorPayload['code'] | 'NETWORK_ERROR',
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function buildHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-guest-token': getOrCreateGuestToken(),
  };

  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;
    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }
  }
  return headers;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = await buildHeaders();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...options,
      headers: {
        ...headers,
        ...(options.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new ApiClientError(
      'Unable to reach the SplitReality server. Please check that the backend is running.',
      'NETWORK_ERROR',
      0
    );
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // non-json
  }

  if (!res.ok) {
    const errPayload = data as Partial<ApiErrorPayload> | null;
    throw new ApiClientError(
      errPayload?.error || `Request failed with status ${res.status}`,
      errPayload?.code || 'INTERNAL_ERROR',
      res.status
    );
  }

  return data as T;
}

export const api = {
  health: () => request<HealthStatus>('/health'),

  generateRealities: (prompt: string) =>
    request<{ session: SessionRecord; realities: RealityRecord[] }>('/generate-realities', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),

  getSession: (sessionId: string) =>
    request<{ session: SessionRecord; realities: RealityRecord[] }>(`/sessions/${sessionId}`),

  regenerateRealities: (sessionId: string) =>
    request<{ session: SessionRecord; newRealities: RealityRecord[]; allRealities: RealityRecord[] }>(
      '/regenerate-realities',
      {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      }
    ),

  openConversation: (realityId: string) =>
    request<ConversationBundle>('/conversations/open', {
      method: 'POST',
      body: JSON.stringify({ realityId }),
    }),

  getConversation: (conversationId: string) =>
    request<ConversationBundle>(`/conversations/${conversationId}`),

  continueStory: (conversationId: string, message: string) =>
    request<{
      userMessage: MessageRecord;
      assistantMessage: MessageRecord;
      storySummary: string;
    }>('/continue-story', {
      method: 'POST',
      body: JSON.stringify({ conversationId, message }),
    }),

  regenerateStory: (realityId: string) =>
    request<ConversationBundle>('/regenerate-story', {
      method: 'POST',
      body: JSON.stringify({ realityId }),
    }),

  createBranch: (params: {
    conversationId: string;
    branchPointMessageId: string;
    branchPrompt: string;
  }) =>
    request<ConversationBundle>('/create-branch', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  saveReality: (realityId: string) =>
    request<{ saved: boolean }>('/save-reality', {
      method: 'POST',
      body: JSON.stringify({ realityId }),
    }),

  deleteReality: (params: { realityId?: string; sessionId?: string }) =>
    request<{ deleted: boolean }>('/delete-reality', {
      method: 'DELETE',
      body: JSON.stringify(params),
    }),

  getHistory: () =>
    request<{
      sessions: Array<
        Omit<SessionRecord, 'realities'> & {
          realities: Array<RealityRecord & { conversations: ConversationBundle['conversation'][] }>;
        }
      >;
      savedRealities: SavedRealityItem[];
    }>('/history'),

  claimGuestExploration: () =>
    request<{ claimedSessions: number; claimedSaved: number }>('/auth/claim-guest', {
      method: 'POST',
    }),
};
