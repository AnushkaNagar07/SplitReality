-- Atomically append a user/assistant turn to a conversation.
-- The conversation row lock serializes concurrent requests. The expected sequence
-- check prevents a response generated from stale history from being appended.

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conversation_seq_unique
  ON public.messages (conversation_id, sequence_number);

DROP INDEX IF EXISTS public.idx_messages_conversation_seq;

CREATE OR REPLACE FUNCTION public.append_story_messages(
  p_conversation_id UUID,
  p_expected_last_sequence INTEGER,
  p_user_content TEXT,
  p_assistant_content TEXT,
  p_updated_summary TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_session_id UUID;
  v_current_last_sequence INTEGER;
  v_user_message public.messages%ROWTYPE;
  v_assistant_message public.messages%ROWTYPE;
BEGIN
  -- Lock the conversation so only one append can check-and-write at a time.
  SELECT r.session_id
    INTO v_session_id
  FROM public.conversations AS c
  JOIN public.realities AS r ON r.id = c.reality_id
  WHERE c.id = p_conversation_id
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found';
  END IF;

  SELECT COALESCE(MAX(m.sequence_number), -1)
    INTO v_current_last_sequence
  FROM public.messages AS m
  WHERE m.conversation_id = p_conversation_id;

  -- The AI response was generated from an earlier snapshot. Do not append it.
  IF v_current_last_sequence <> p_expected_last_sequence THEN
    RETURN jsonb_build_object(
      'conflict', true,
      'current_last_sequence', v_current_last_sequence
    );
  END IF;

  INSERT INTO public.messages (
    conversation_id, role, content, sequence_number
  )
  VALUES (
    p_conversation_id, 'user', p_user_content, v_current_last_sequence + 1
  )
  RETURNING * INTO v_user_message;

  INSERT INTO public.messages (
    conversation_id, role, content, sequence_number
  )
  VALUES (
    p_conversation_id, 'assistant', p_assistant_content, v_current_last_sequence + 2
  )
  RETURNING * INTO v_assistant_message;

  UPDATE public.conversations
  SET story_summary = p_updated_summary,
      updated_at = NOW()
  WHERE id = p_conversation_id;

  UPDATE public.sessions
  SET updated_at = NOW()
  WHERE id = v_session_id;

  RETURN jsonb_build_object(
    'conflict', false,
    'user_message', to_jsonb(v_user_message),
    'assistant_message', to_jsonb(v_assistant_message)
  );
END;
$$;

-- The application calls this RPC with its server-side service-role client only.
REVOKE ALL ON FUNCTION public.append_story_messages(UUID, INTEGER, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_story_messages(UUID, INTEGER, TEXT, TEXT, TEXT)
  TO service_role;
