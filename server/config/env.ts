import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT || 8787),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  supabaseUrl: (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  openAiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  openAiModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
  nodeEnv: process.env.NODE_ENV || 'development',
};

export function isAiConfigured(): boolean {
  return env.openAiApiKey.length > 0;
}

export function isSupabaseConfigured(): boolean {
  return env.supabaseUrl.length > 0 && env.supabaseServiceRoleKey.length > 0;
}
