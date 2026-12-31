-- Make story-message appends atomic and protect sequence numbers from duplicates.

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conversation_seq_unique
  ON public.messages(conversation_id, sequence_number);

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
  v_last_sequence INTEGER;
  v_user_message public.messages%ROWTYPE;
  v_assistant_message public.messages%ROWTYPE;
BEGIN
  -- Serialize appends for this conversation.
  SELECT s.id
    INTO v_session_id
    FROM public.conversations c
    JOIN public.realities r ON r.id = c.reality_id
    JOIN public.sessions s ON s.id = r.session_id
   WHERE c.id = p_conversation_id
   FOR UPDATE OF c;

  IF v_session_id IS NULL THEN
    RAISE EXCEPTION 'Conversation not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(MAX(m.sequence_number), -1)
    INTO v_last_sequence
    FROM public.messages m
   WHERE m.conversation_id = p_conversation_id;

  -- The AI response was generated from the expected history. Do not append it
  -- if another request has already changed that history.
  IF v_last_sequence <> p_expected_last_sequence THEN
    RETURN jsonb_build_object(
      'conflict', true,
      'current_last_sequence', v_last_sequence
    );
  END IF;

  INSERT INTO public.messages (conversation_id, role, content, sequence_number)
  VALUES (p_conversation_id, 'user', p_user_content, v_last_sequence + 1)
  RETURNING * INTO v_user_message;

  INSERT INTO public.messages (conversation_id, role, content, sequence_number)
  VALUES (p_conversation_id, 'assistant', p_assistant_content, v_last_sequence + 2)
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

REVOKE ALL ON FUNCTION public.append_story_messages(UUID, INTEGER, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_story_messages(UUID, INTEGER, TEXT, TEXT, TEXT)
  TO service_role;
