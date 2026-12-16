-- SplitReality Database Schema & Row Level Security (Supabase PostgreSQL)
-- Run this migration in your Supabase SQL editor or via `supabase db push`.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatically create profile on new auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'username', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. SESSIONS
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_token TEXT,
  original_prompt TEXT NOT NULL CHECK (char_length(original_prompt) BETWEEN 3 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sessions_owner_check CHECK (user_id IS NOT NULL OR guest_token IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_guest_token ON public.sessions(guest_token, updated_at DESC) WHERE guest_token IS NOT NULL;

-- 3. REALITIES
CREATE TABLE IF NOT EXISTS public.realities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  reality_number INTEGER NOT NULL CHECK (reality_number > 0),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  narrative_direction TEXT NOT NULL,
  opening_scene TEXT NOT NULL,
  accent_theme TEXT NOT NULL DEFAULT 'blush',
  generation_version INTEGER NOT NULL DEFAULT 1 CHECK (generation_version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_realities_session_version ON public.realities(session_id, generation_version DESC, reality_number ASC);

-- 4. CONVERSATIONS
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reality_id UUID NOT NULL REFERENCES public.realities(id) ON DELETE CASCADE,
  parent_conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  branch_point_message_id UUID,
  branch_label TEXT,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number > 0),
  story_summary TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_reality ON public.conversations(reality_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_parent ON public.conversations(parent_conversation_id) WHERE parent_conversation_id IS NOT NULL;

-- 5. MESSAGES
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  sequence_number INTEGER NOT NULL CHECK (sequence_number >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_seq ON public.messages(conversation_id, sequence_number ASC);

-- Add deferred FK from conversations.branch_point_message_id -> messages.id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_branch_point_message'
  ) THEN
    ALTER TABLE public.conversations
      ADD CONSTRAINT fk_branch_point_message
      FOREIGN KEY (branch_point_message_id)
      REFERENCES public.messages(id)
      ON DELETE SET NULL;
  END IF;
END $$;

-- 6. SAVED_REALITIES
CREATE TABLE IF NOT EXISTS public.saved_realities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_token TEXT,
  reality_id UUID NOT NULL REFERENCES public.realities(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT saved_realities_owner_check CHECK (user_id IS NOT NULL OR guest_token IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_realities_user_unique
  ON public.saved_realities(user_id, reality_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_realities_guest_unique
  ON public.saved_realities(guest_token, reality_id) WHERE guest_token IS NOT NULL;

-- updated_at trigger helper
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sessions_updated_at ON public.sessions;
CREATE TRIGGER trg_sessions_updated_at
  BEFORE UPDATE ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON public.conversations;
CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- =====================================================================
-- ROW LEVEL SECURITY (RLS)
-- =====================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.realities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_realities ENABLE ROW LEVEL SECURITY;

-- PROFILES policies
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- SESSIONS policies (authenticated users own rows where user_id = auth.uid())
-- Guest sessions are accessed securely through the server backend using guest_token verification.
CREATE POLICY "sessions_select_own" ON public.sessions
  FOR SELECT USING (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "sessions_insert_own" ON public.sessions
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "sessions_update_own" ON public.sessions
  FOR UPDATE USING (auth.uid() IS NOT NULL AND user_id = auth.uid())
  WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "sessions_delete_own" ON public.sessions
  FOR DELETE USING (auth.uid() IS NOT NULL AND user_id = auth.uid());

-- REALITIES policies (via session ownership)
CREATE POLICY "realities_select_own" ON public.realities
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = realities.session_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "realities_insert_own" ON public.realities
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = realities.session_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "realities_delete_own" ON public.realities
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = realities.session_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );

-- CONVERSATIONS policies (via reality -> session ownership)
CREATE POLICY "conversations_select_own" ON public.conversations
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM public.realities r
      JOIN public.sessions s ON s.id = r.session_id
      WHERE r.id = conversations.reality_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "conversations_insert_own" ON public.conversations
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.realities r
      JOIN public.sessions s ON s.id = r.session_id
      WHERE r.id = conversations.reality_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "conversations_update_own" ON public.conversations
  FOR UPDATE USING (
    EXISTS (
      SELECT 1
      FROM public.realities r
      JOIN public.sessions s ON s.id = r.session_id
      WHERE r.id = conversations.reality_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "conversations_delete_own" ON public.conversations
  FOR DELETE USING (
    EXISTS (
      SELECT 1
      FROM public.realities r
      JOIN public.sessions s ON s.id = r.session_id
      WHERE r.id = conversations.reality_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );

-- MESSAGES policies (via conversation -> reality -> session ownership)
CREATE POLICY "messages_select_own" ON public.messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM public.conversations c
      JOIN public.realities r ON r.id = c.reality_id
      JOIN public.sessions s ON s.id = r.session_id
      WHERE c.id = messages.conversation_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "messages_insert_own" ON public.messages
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.conversations c
      JOIN public.realities r ON r.id = c.reality_id
      JOIN public.sessions s ON s.id = r.session_id
      WHERE c.id = messages.conversation_id AND auth.uid() IS NOT NULL AND s.user_id = auth.uid()
    )
  );

-- SAVED_REALITIES policies
CREATE POLICY "saved_realities_select_own" ON public.saved_realities
  FOR SELECT USING (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "saved_realities_insert_own" ON public.saved_realities
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "saved_realities_delete_own" ON public.saved_realities
  FOR DELETE USING (auth.uid() IS NOT NULL AND user_id = auth.uid());
