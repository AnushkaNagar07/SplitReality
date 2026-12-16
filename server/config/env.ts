import 'dotenv/config';

const rawOpenAiKey = (process.env.OPENAI_API_KEY || '').trim();
const rawGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
const usingGeminiFallback = rawOpenAiKey.length === 0 && rawGeminiKey.length > 0;
const resolvedBaseUrl =
  (process.env.OPENAI_BASE_URL || '').trim() ||
  (usingGeminiFallback ? 'https://generativelanguage.googleapis.com/v1beta/openai/' : '');
const primaryModel = (
  usingGeminiFallback
    ? process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    : process.env.OPENAI_MODEL || 'gpt-4o-mini'
).trim();
const isGeminiEndpoint =
  usingGeminiFallback || resolvedBaseUrl.includes('generativelanguage.googleapis.com');

const DEFAULT_GEMINI_FALLBACKS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview',
];

function buildModelCandidates(): string[] {
  const candidates = isGeminiEndpoint ? [primaryModel, ...DEFAULT_GEMINI_FALLBACKS] : [primaryModel];
  return Array.from(new Set(candidates.filter(Boolean)));
}

export const env = {
  port: Number(process.env.PORT || 8787),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  supabaseUrl: (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  openAiApiKey: rawOpenAiKey || rawGeminiKey,
  openAiBaseUrl: resolvedBaseUrl,
  openAiModel: primaryModel,
  openAiModels: buildModelCandidates(),
  nodeEnv: process.env.NODE_ENV || 'development',
};

export function isAiConfigured(): boolean {
  return env.openAiApiKey.length > 0;
}

export function isSupabaseConfigured(): boolean {
  return env.supabaseUrl.length > 0 && env.supabaseServiceRoleKey.length > 0;
}
