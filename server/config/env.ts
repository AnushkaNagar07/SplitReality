import 'dotenv/config';

const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
const geminiBaseUrl = 'https://generativelanguage.googleapis.com/v1beta/openai/';
const primaryGeminiModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
const DEFAULT_GEMINI_FALLBACKS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview',
];

function buildGeminiModelCandidates(): string[] {
  return Array.from(new Set([primaryGeminiModel, ...DEFAULT_GEMINI_FALLBACKS].filter(Boolean)));
}

export const env = {
  port: Number(process.env.PORT || 8787),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  supabaseUrl: (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  geminiApiKey,
  geminiBaseUrl,
  geminiModel: primaryGeminiModel,
  geminiModels: buildGeminiModelCandidates(),
  nodeEnv: process.env.NODE_ENV || 'development',
};

export function isAiConfigured(): boolean {
  return env.geminiApiKey.length > 0;
}

export function isSupabaseConfigured(): boolean {
  return env.supabaseUrl.length > 0 && env.supabaseServiceRoleKey.length > 0;
}
