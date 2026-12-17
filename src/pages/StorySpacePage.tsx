import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUp,
  Eye,
  GitBranch,
  MessageSquareText,
} from 'lucide-react';
import { api, ApiClientError } from '@/lib/api';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RealityAtmosphereBackdrop } from '@/components/room/RealityAtmosphereBackdrop';
import { RoomHeaderControls } from '@/components/room/RoomHeaderControls';
import { getRoomAtmosphereSpec, type RoomAtmosphereSpec } from '@/components/crossroads/palette';
import type { ConversationBundle, MessageRecord, PastelAccent } from '@shared/types';

interface RoomLocationState {
  fromTransition?: boolean;
  accentTheme?: PastelAccent;
  preloadedBundle?: ConversationBundle;
}

type RoomViewMode = 'immersive' | 'conversation';

/** Delicate minimal hourglass glyph aligned to Reference A's left AI response marker */
function HourglassGlyph({
  color,
  animated = false,
}: {
  color: string;
  animated?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 20 24"
      className={`w-4 h-5 shrink-0 mt-1 ${animated ? 'animate-pulse motion-reduce:animate-none' : ''}`}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4.5 2.5H15.5M4.5 21.5H15.5M5.8 2.5C5.8 7 10 9.6 10 12C10 14.4 5.8 17 5.8 21.5M14.2 2.5C14.2 7 10 9.6 10 12C10 14.4 14.2 17 14.2 21.5"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.6 5.2H12.4L10 8.5L7.6 5.2ZM7.4 19.3L10 16.4L12.6 19.3H7.4Z"
        fill={color}
        fillOpacity="0.45"
      />
    </svg>
  );
}

/** Tiny path color dot matching Crossroads pastel colours */
function PathColorDot({ atmosphere }: { atmosphere: RoomAtmosphereSpec }) {
  return (
    <span
      className="inline-block w-2.5 h-2.5 rounded-full border shrink-0 shadow-[0_1px_4px_rgba(53,34,56,0.18)]"
      style={{
        backgroundColor: atmosphere.dotHex,
        borderColor: 'rgba(255, 255, 255, 0.65)',
      }}
      aria-hidden="true"
    />
  );
}

export function StorySpacePage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const roomState = (location.state as RoomLocationState | null) ?? null;
  const matchingPreloaded =
    roomState?.preloadedBundle && roomState.preloadedBundle.conversation.id === conversationId
      ? roomState.preloadedBundle
      : null;

  const [bundle, setBundle] = useState<ConversationBundle | null>(matchingPreloaded);
  const [loading, setLoading] = useState(!matchingPreloaded);
  const [error, setError] = useState<string | null>(null);
  const [roomRevealed, setRoomRevealed] = useState(() => {
    if (!roomState?.fromTransition) return true;
    return (
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    );
  });

  // Shared conversation state preserved seamlessly across mode toggles
  const [modeOverride, setModeOverride] = useState<RoomViewMode | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [confirmRegenOpen, setConfirmRegenOpen] = useState(false);
  const [regeneratingStory, setRegeneratingStory] = useState(false);

  // Branch dialog state
  const [branchTargetMsg, setBranchTargetMsg] = useState<MessageRecord | null>(null);
  const [branchPrompt, setBranchPrompt] = useState('');
  const [branching, setBranching] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const prevMsgCountRef = useRef<number>(matchingPreloaded?.messages.length ?? 0);
  const formRef = useRef<HTMLFormElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const branchDialogRef = useRef<HTMLDialogElement>(null);

  const composerId = useId();
  const branchTitleId = useId();
  const branchInputId = useId();

  const loadConversation = useCallback(async () => {
    if (!conversationId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getConversation(conversationId);
      setBundle(data);
      prevMsgCountRef.current = data.messages.length;
      document.title = `${data.reality.title} — SplitReality`;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load this storyline.');
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    setModeOverride(null);
    setSendError(null);
    if (matchingPreloaded) {
      setBundle(matchingPreloaded);
      prevMsgCountRef.current = matchingPreloaded.messages.length;
      setLoading(false);
      setError(null);
      document.title = `${matchingPreloaded.reality.title} — SplitReality`;
      return;
    }
    loadConversation();
  }, [conversationId, matchingPreloaded, loadConversation]);

  useEffect(() => {
    if (!roomState?.fromTransition || roomRevealed) return;
    const raf = requestAnimationFrame(() => setRoomRevealed(true));
    return () => cancelAnimationFrame(raf);
  }, [roomState?.fromTransition, roomRevealed]);

  const hasUserReply = Boolean(bundle?.messages.some((m) => m.role === 'user'));
  const activeMode: RoomViewMode = modeOverride ?? (hasUserReply ? 'conversation' : 'immersive');
  const messageCount = bundle?.messages.length ?? 0;

  // Scroll only inside the Conversation Panel container when new turns arrive (never scroll the outer page on opening load)
  useEffect(() => {
    const prev = prevMsgCountRef.current;
    prevMsgCountRef.current = messageCount;
    if (activeMode !== 'conversation') return;
    if ((messageCount > prev || sending) && chatScrollRef.current) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: reduced ? 'auto' : 'smooth',
      });
    }
  }, [messageCount, sending, activeMode]);

  // Manage native branch <dialog>
  useEffect(() => {
    const dialog = branchDialogRef.current;
    if (!dialog) return;
    if (branchTargetMsg && !dialog.open) {
      dialog.showModal();
    } else if (!branchTargetMsg && dialog.open) {
      dialog.close();
    }
  }, [branchTargetMsg]);

  useEffect(() => {
    const dialog = branchDialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      setBranchTargetMsg(null);
      setBranchError(null);
    };
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, []);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || sending) return;
    const text = draft.trim();
    if (!text) return;

    setSendError(null);
    setSending(true);
    if (activeMode === 'immersive') {
      setModeOverride('conversation');
    }

    const optimisticId = `pending-${Date.now()}`;
    const optimisticMsg: MessageRecord = {
      id: optimisticId,
      conversation_id: bundle.conversation.id,
      role: 'user',
      content: text,
      sequence_number: (bundle.messages[bundle.messages.length - 1]?.sequence_number ?? 0) + 1,
      created_at: new Date().toISOString(),
    };

    setDraft('');
    setBundle((prev) =>
      prev ? { ...prev, messages: [...prev.messages, optimisticMsg] } : prev
    );

    try {
      const res = await api.continueStory(bundle.conversation.id, text);
      setBundle((prev) => {
        if (!prev) return prev;
        const filtered = prev.messages.filter((m) => m.id !== optimisticId);
        return {
          ...prev,
          conversation: { ...prev.conversation, story_summary: res.storySummary },
          messages: [...filtered, res.userMessage, res.assistantMessage],
        };
      });
    } catch (err) {
      setBundle((prev) =>
        prev
          ? { ...prev, messages: prev.messages.filter((m) => m.id !== optimisticId) }
          : prev
      );
      setDraft(text);
      setSendError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not continue the storyline right now. Please try sending again.'
      );
    } finally {
      setSending(false);
      composerRef.current?.focus();
    }
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      formRef.current?.requestSubmit();
    }
  };

  const handleToggleSave = async () => {
    if (!bundle || saving) return;
    setSaving(true);
    try {
      if (bundle.reality.is_saved) {
        await api.deleteReality({ realityId: bundle.reality.id });
      } else {
        await api.saveReality(bundle.reality.id);
      }
      setBundle((prev) =>
        prev ? { ...prev, reality: { ...prev.reality, is_saved: !prev.reality.is_saved } } : prev
      );
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to update saved state.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateStory = async () => {
    if (!bundle) return;
    setConfirmRegenOpen(false);
    setRegeneratingStory(true);
    setSendError(null);
    try {
      const nextBundle = await api.regenerateStory(bundle.reality.id);
      navigate(`/story/${nextBundle.conversation.id}`);
    } catch (err) {
      setSendError(
        err instanceof Error
          ? err.message
          : 'Unable to create a new interpretation right now. This story remains safe.'
      );
    } finally {
      setRegeneratingStory(false);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !branchTargetMsg || branching) return;
    const text = branchPrompt.trim();
    if (text.length < 3) {
      setBranchError('Please enter at least 3 characters describing the new divergence.');
      return;
    }

    setBranching(true);
    setBranchError(null);
    try {
      const created = await api.createBranch({
        conversationId: bundle.conversation.id,
        branchPointMessageId: branchTargetMsg.id,
        branchPrompt: text,
      });
      setBranchTargetMsg(null);
      setBranchPrompt('');
      navigate(`/story/${created.conversation.id}`);
    } catch (err) {
      setBranchError(err instanceof Error ? err.message : 'Unable to create branch.');
    } finally {
      setBranching(false);
    }
  };

  const handleToggleMode = () => {
    setModeOverride(activeMode === 'immersive' ? 'conversation' : 'immersive');
  };

  if (loading) {
    const loadingAtmosphere = getRoomAtmosphereSpec(undefined, roomState?.accentTheme);
    return (
      <section
        className="theme-editorial relative h-[calc(100dvh-4.5rem)] min-h-[460px] flex flex-col items-center justify-center gap-4 px-4"
        style={{ backgroundColor: loadingAtmosphere.fallbackHex }}
      >
        <div className="w-10 h-10 rounded-full border-2 border-[#352238]/20 border-t-[#352238] animate-spin" />
        <p className="font-display text-2xl text-[#352238]">Entering this reality…</p>
      </section>
    );
  }

  if (error || !bundle) {
    return (
      <section className="theme-editorial max-w-xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <div className="rounded-3xl p-8 space-y-4 bg-[#FAF7F2]/95 border border-[var(--border-subtle)] shadow-sm">
          <AlertCircle className="w-8 h-8 text-[#8c324a] mx-auto" aria-hidden="true" />
          <h1 className="text-3xl font-medium text-[#352238]">Storyline unavailable</h1>
          <p className="text-sm text-[var(--plum-700)]">{error || 'Conversation not found.'}</p>
          <Link to="/realities" className="btn-plum">
            Go to My Realities
          </Link>
        </div>
      </section>
    );
  }

  const { conversation, reality, session, messages, branches, sibling_versions, parent_conversation } =
    bundle;
  const atmosphere = getRoomAtmosphereSpec(reality.reality_number, reality.accent_theme);

  // Immersive Reality View presents the AI-generated opening story (or latest narrator voice)
  const immersivePassage =
    messages.find((m) => m.role === 'assistant')?.content || reality.opening_scene;

  const isImmersive = activeMode === 'immersive';

  return (
    <div className="theme-editorial relative h-[calc(100dvh-4.5rem)] min-h-[460px] overflow-hidden flex flex-col">
      {/* Unified Cinematic Landscape Background matching Path 01-04 */}
      <RealityAtmosphereBackdrop
        atmosphere={atmosphere}
        mode={activeMode}
        fadeFromTransition={Boolean(roomState?.fromTransition)}
      />

      <div
        className={`relative z-10 flex-1 min-h-0 flex flex-col transition-opacity duration-700 ease-out motion-reduce:transition-none ${
          roomRevealed ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Top Navigation & Reality Controls */}
        <RoomHeaderControls
          sessionId={session.id}
          isSaved={Boolean(reality.is_saved)}
          saving={saving}
          regenerating={regeneratingStory}
          activeMode={activeMode}
          currentConversationId={conversation.id}
          parentConversation={parent_conversation}
          siblingVersions={sibling_versions}
          branches={branches}
          onToggleSave={handleToggleSave}
          onToggleMode={handleToggleMode}
          onRequestRegenerate={() => setConfirmRegenOpen(true)}
        />

        {/* STAGE 7.1 MODE CONTENT */}
        {isImmersive ? (
          <main className="flex-1 min-h-0 flex flex-col justify-between px-4 sm:px-6 pt-2 sm:pt-3 pb-4 sm:pb-6 max-w-4xl w-full mx-auto">
            {/* Upper Sky Heading: Path Indicator + Reality Title + Original Scenario */}
            <header className="text-center space-y-1.5 sm:space-y-2 shrink-0 px-2">
              <div className="inline-flex items-center justify-center gap-2 text-[11px] sm:text-xs font-medium tracking-[0.2em] uppercase text-[#352238]/80">
                <PathColorDot atmosphere={atmosphere} />
                <span>{atmosphere.pathLabel}</span>
              </div>

              <h1 className="font-display text-3xl sm:text-[2.65rem] font-medium text-[#352238] leading-[1.14]">
                {reality.title}
              </h1>

              <p className="font-display italic text-base sm:text-[1.25rem] text-[#352238]/90 max-w-2xl mx-auto line-clamp-2">
                {session.original_prompt}
              </p>
            </header>

            {/* Open Valley Vista */}
            <div className="flex-1 min-h-[2rem]" aria-hidden="true" />

            {/* Lower Valley Storytelling Prose + Reserved Choice Slot + Floating Pill Composer */}
            <div className="shrink-0 space-y-3 sm:space-y-4">
              <div
                className="max-w-3xl mx-auto max-h-[38dvh] overflow-y-auto px-3 sm:px-6 text-center [scrollbar-width:thin]"
                tabIndex={0}
                aria-label="Opening story"
              >
                <p
                  className="font-display text-[17px] sm:text-[1.32rem] leading-[1.56] text-[#FAF7F2] whitespace-pre-wrap"
                  style={{
                    color: '#FAF7F2',
                    textShadow: '0 2px 16px rgba(16, 10, 20, 0.62)',
                  }}
                >
                  {immersivePassage}
                </p>
              </div>

              {/* Reserved vertical slot for Stage 7.2 three contextual suggestions (no placeholder chips yet) */}
              <div
                data-reserved-choices-slot="stage-7.2"
                className="h-2 sm:h-6"
                aria-hidden="true"
              />

              {sendError && (
                <div
                  role="alert"
                  className="max-w-xl mx-auto flex items-start gap-2 rounded-2xl bg-[#FAF7F2]/95 border border-[#d68c9a] px-4 py-2.5 text-xs sm:text-sm text-[#5c1e2e] shadow-md"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{sendError}</span>
                </div>
              )}

              <div className="flex items-center justify-center gap-2.5 max-w-xl w-full mx-auto">
                <form
                  ref={formRef}
                  onSubmit={handleSendMessage}
                  className="flex-1 min-w-0 rounded-full bg-[#FAF7F2]/96 border border-white/85 shadow-[0_14px_38px_-12px_rgba(36,20,39,0.32)] pl-5 pr-2 py-1.5 flex items-center gap-2"
                >
                  <label htmlFor={composerId} className="visually-hidden">
                    Write your own next move or continue this reality
                  </label>
                  <textarea
                    ref={composerRef}
                    id={composerId}
                    name="message"
                    rows={1}
                    maxLength={1500}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Write your own next move…"
                    disabled={sending}
                    className="w-full bg-transparent border-0 px-1 py-2 text-sm sm:text-[15px] text-[#352238] placeholder:text-[#6E5673] placeholder:italic focus:outline-none resize-none leading-snug max-h-28"
                  />
                  <button
                    type="submit"
                    disabled={sending || draft.trim().length === 0}
                    aria-label="Send message"
                    className="w-10 h-10 rounded-full bg-[#352238] hover:bg-[#241427] disabled:opacity-45 disabled:cursor-not-allowed text-[#FAF7F2] inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>

                {/* Mobile inline mode toggle; positioned at bottom-right on md+ viewports matching Reference C */}
                <button
                  type="button"
                  onClick={handleToggleMode}
                  aria-label="Switch to Conversation Mode"
                  title="Conversation Mode"
                  className="md:hidden w-11 h-11 rounded-full bg-[#FAF7F2]/92 hover:bg-[#FAF7F2] backdrop-blur-md border border-white/80 text-[#352238] shadow-md inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <MessageSquareText className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </main>
        ) : (
          <main className="flex-1 min-h-0 flex flex-col px-3 sm:px-6 pt-2.5 sm:pt-3 pb-4 sm:pb-6">
            {/* Reference A Centered Warm Translucent Ivory Conversation Panel */}
            <section
              aria-label="Reality conversation panel"
              className="w-full max-w-3xl mx-auto flex-1 min-h-0 flex flex-col rounded-[1.75rem] border border-white/75 backdrop-blur-md shadow-[0_24px_64px_-22px_rgba(36,20,39,0.28)] overflow-hidden"
              style={{ backgroundColor: 'rgba(250, 247, 242, 0.85)' }}
            >
              {/* Stationary Panel Header */}
              <header className="px-5 sm:px-9 pt-5 sm:pt-7 pb-4 border-b border-[#352238]/14 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-[11px] font-medium tracking-[0.2em] uppercase text-[#352238]/75">
                    <PathColorDot atmosphere={atmosphere} />
                    <span>{atmosphere.pathLabel}</span>
                    {conversation.parent_conversation_id && (
                      <span className="inline-flex items-center gap-1 ml-1 px-2 py-0.5 rounded-full bg-[var(--pastel-mint)]/85 text-[10px] tracking-normal normal-case text-[#352238]">
                        <GitBranch className="w-3 h-3" aria-hidden="true" />
                        Branched
                      </span>
                    )}
                    {conversation.version_number > 1 && (
                      <span className="text-[11px] tracking-normal normal-case text-[#6E5673]">
                        · v{conversation.version_number}
                      </span>
                    )}
                  </div>

                  {/* Quick inline mode switch inside panel top-right for effortless discoverability */}
                  <button
                    type="button"
                    onClick={handleToggleMode}
                    aria-label="Switch to Immersive Mode"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#553E59] hover:text-[#352238] px-2.5 py-1 rounded-full hover:bg-[#352238]/6 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Immersive view</span>
                  </button>
                </div>

                <h1 className="font-display text-2xl sm:text-[2.15rem] font-medium text-[#352238] leading-[1.16] mt-1">
                  {reality.title}
                </h1>

                <p className="font-display italic text-sm sm:text-lg text-[#352238]/85 mt-0.5 line-clamp-2">
                  {session.original_prompt}
                </p>

                {/* Active branches & sibling versions */}
                {(sibling_versions.length > 1 || parent_conversation || branches.length > 0) && (
                  <div className="pt-3 mt-3 border-t border-[#352238]/10 flex flex-wrap items-center gap-2 text-xs">
                    {parent_conversation && (
                      <Link
                        to={`/story/${parent_conversation.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/75 hover:bg-white border border-[#352238]/12 text-[#352238] no-underline font-medium"
                      >
                        Parent Storyline
                      </Link>
                    )}

                    {sibling_versions.length > 1 &&
                      sibling_versions.map((ver) => (
                        <Link
                          key={ver.id}
                          to={`/story/${ver.id}`}
                          className={`inline-flex items-center px-2.5 py-1 rounded-full font-medium no-underline transition-colors ${
                            ver.id === conversation.id
                              ? 'bg-[#352238] text-[#FAF7F2]'
                              : 'bg-white/70 text-[#553E59] border border-[#352238]/12 hover:bg-white'
                          }`}
                        >
                          Interpretation {ver.version_number}
                        </Link>
                      ))}

                    {branches.map((b) => (
                      <Link
                        key={b.id}
                        to={`/story/${b.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--pastel-mint)]/75 hover:bg-[var(--pastel-mint)] border border-[#352238]/12 text-[#352238] no-underline font-medium"
                      >
                        <GitBranch className="w-3 h-3" aria-hidden="true" />
                        <span>{b.branch_label || 'Alternate turn'}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </header>

              {/* Independently Scrollable Conversation Thread */}
              <div
                ref={chatScrollRef}
                className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-9 py-5 sm:py-6 space-y-5"
                aria-live="polite"
                aria-relevant="additions"
              >
                {messages.map((msg, index) => {
                  const isUser = msg.role === 'user';
                  const isPending = msg.id.startsWith('pending-');
                  const isOpeningAssistant = !isUser && index === 0;

                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex flex-col items-end space-y-1.5">
                        <div
                          className="max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-2.5 text-[14.5px] sm:text-[15.5px] text-[#352238] leading-relaxed border shadow-xs whitespace-pre-wrap"
                          style={{
                            backgroundColor: atmosphere.bubbleBg,
                            borderColor: atmosphere.bubbleBorder,
                          }}
                        >
                          {msg.content}
                        </div>

                        {!isPending && (
                          <button
                            type="button"
                            onClick={() => {
                              setBranchTargetMsg(msg);
                              setBranchPrompt('');
                              setBranchError(null);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer pr-1"
                            style={{ color: atmosphere.branchLinkColor }}
                          >
                            <GitBranch className="w-3 h-3" aria-hidden="true" />
                            <span>Branch from here</span>
                          </button>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex flex-col items-start space-y-2">
                      {isOpeningAssistant ? (
                        <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#6E5673]">
                          {conversation.parent_conversation_id ? 'Branched Reality' : 'Opening Moment'}
                        </span>
                      ) : null}

                      <div className="flex items-start gap-3 max-w-[96%] sm:max-w-[90%]">
                        {!isOpeningAssistant && (
                          <HourglassGlyph color={atmosphere.hourglassColor} />
                        )}

                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="text-[15px] sm:text-base text-[#352238] leading-[1.7] whitespace-pre-wrap">
                            {msg.content}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setBranchTargetMsg(msg);
                              setBranchPrompt('');
                              setBranchError(null);
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-medium italic hover:underline cursor-pointer"
                            style={{ color: atmosphere.branchLinkColor }}
                          >
                            <GitBranch className="w-3.5 h-3.5 not-italic" aria-hidden="true" />
                            <span>Branch from here</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {sending && (
                  <div role="status" className="flex items-center gap-3 text-sm text-[#553E59]">
                    <HourglassGlyph color={atmosphere.hourglassColor} animated />
                    <span>The alternate timeline is unfolding…</span>
                  </div>
                )}
              </div>

              {/* Persistent Message Input Anchored at Panel Bottom */}
              <div className="shrink-0 px-4 sm:px-8 pb-4 sm:pb-6 pt-2">
                {sendError && (
                  <div
                    role="alert"
                    className="mb-3 flex items-start gap-2 rounded-2xl bg-[#fde2e4]/95 border border-[#d68c9a] px-4 py-2.5 text-xs sm:text-sm text-[#5c1e2e] shadow-xs"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{sendError}</span>
                  </div>
                )}

                <form
                  ref={formRef}
                  onSubmit={handleSendMessage}
                  className="rounded-full bg-white/92 border border-[#352238]/12 shadow-sm pl-5 pr-2 py-1.5 flex items-center gap-2"
                >
                  <label htmlFor={composerId} className="visually-hidden">
                    Continue the storyline or ask what happens next
                  </label>
                  <textarea
                    ref={composerRef}
                    id={composerId}
                    name="message"
                    rows={1}
                    maxLength={1500}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="What happens next?"
                    disabled={sending}
                    className="w-full bg-transparent border-0 px-1 py-2 text-sm sm:text-[15px] text-[#352238] placeholder:text-[#6E5673] focus:outline-none resize-none leading-snug max-h-28"
                  />
                  <button
                    type="submit"
                    disabled={sending || draft.trim().length === 0}
                    aria-label="Send message"
                    className="w-10 h-10 rounded-full bg-[#352238] hover:bg-[#241427] disabled:opacity-45 disabled:cursor-not-allowed text-[#FAF7F2] inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </section>
          </main>
        )}

        {/* Desktop Corner Mode Toggle (Reference C bottom-right trigger in Immersive Mode) */}
        {isImmersive && (
          <button
            type="button"
            onClick={handleToggleMode}
            aria-label="Switch to Conversation Mode"
            title="Switch to Conversation Mode"
            className="hidden md:inline-flex fixed bottom-6 right-6 z-30 w-11 h-11 rounded-full bg-[#FAF7F2]/90 hover:bg-[#FAF7F2] backdrop-blur-md border border-white/80 text-[#352238] shadow-[0_10px_28px_-10px_rgba(36,20,39,0.28)] items-center justify-center transition-transform hover:scale-105 cursor-pointer"
          >
            <MessageSquareText className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Confirmation Dialog for Story Regeneration */}
      <ConfirmDialog
        open={confirmRegenOpen}
        title="Create a new story interpretation?"
        description="Your current conversation will remain safely preserved in your history and accessible under Story versions. A fresh opening and storyline interpretation for this same reality will be created separately."
        confirmLabel="Create New Version"
        cancelLabel="Keep Current View"
        onConfirm={handleRegenerateStory}
        onCancel={() => setConfirmRegenOpen(false)}
      />

      {/* Native <dialog> for Branching from a Message */}
      <dialog
        ref={branchDialogRef}
        aria-labelledby={branchTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <form onSubmit={handleCreateBranch} className="p-6 sm:p-7 space-y-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.16em] text-[var(--mauve-600)]">
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              Split From This Moment
            </span>
            <h2 id={branchTitleId} className="font-display text-2xl sm:text-3xl font-medium text-[#352238]">
              Create an alternate branch
            </h2>
          </div>

          {branchTargetMsg && (
            <div className="rounded-2xl bg-[var(--pastel-cream)] border border-[var(--border-subtle)] p-3.5 text-xs text-[var(--plum-700)] line-clamp-3">
              <span className="font-semibold text-[#352238]">Branching after: </span>
              “{branchTargetMsg.content}”
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor={branchInputId} className="block text-sm font-medium text-[#352238]">
              What changes in this new branch?
            </label>
            <textarea
              id={branchInputId}
              name="branchPrompt"
              rows={3}
              required
              autoFocus
              maxLength={600}
              value={branchPrompt}
              onChange={(e) => setBranchPrompt(e.target.value)}
              placeholder="e.g., What if I rejected the opportunity instead?"
              className="w-full rounded-2xl bg-white border border-[var(--border-strong)] px-3.5 py-2.5 text-sm sm:text-base text-[#352238] placeholder:text-[var(--mauve-500)]"
            />
          </div>

          {branchError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-[#fde2e4] border border-[#d68c9a] px-3 py-2 text-xs text-[#5c1e2e]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{branchError}</span>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-1">
            <button
              type="button"
              disabled={branching}
              onClick={() => setBranchTargetMsg(null)}
              className="btn-ghost-mauve"
            >
              Cancel
            </button>
            <button type="submit" disabled={branching} className="btn-plum">
              {branching ? 'Branching…' : 'Open New Branch'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
