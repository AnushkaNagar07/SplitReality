import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  GitBranch,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { api, ApiClientError } from '@/lib/api';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RealityRoomCanvas } from '@/components/room/RealityRoomCanvas';
import { getRealityVisualTheme } from '@/components/crossroads/palette';
import type { ConversationBundle, MessageRecord, PastelAccent } from '@shared/types';

interface RoomLocationState {
  fromTransition?: boolean;
  accentTheme?: PastelAccent;
  preloadedBundle?: ConversationBundle;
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

  const bottomRef = useRef<HTMLDivElement>(null);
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
      document.title = `${data.reality.title} — SplitReality`;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load this storyline.');
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    if (matchingPreloaded) {
      setBundle(matchingPreloaded);
      setLoading(false);
      setError(null);
      document.title = `${matchingPreloaded.reality.title} — SplitReality`;
      return;
    }
    loadConversation();
  }, [matchingPreloaded, loadConversation]);

  useEffect(() => {
    if (!roomState?.fromTransition || roomRevealed) return;
    const raf = requestAnimationFrame(() => setRoomRevealed(true));
    return () => cancelAnimationFrame(raf);
  }, [roomState?.fromTransition, roomRevealed]);

  // Auto-scroll to newest message when messages count changes
  const messageCount = bundle?.messages.length ?? 0;
  useEffect(() => {
    if (messageCount > 0) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messageCount, sending]);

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

    // Optimistic display of user's message while preserving rollback on failure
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
      // Restore draft and remove optimistic message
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

  if (loading) {
    const loadingTheme = getRealityVisualTheme(roomState?.accentTheme);
    return (
      <section
        className="relative h-[calc(100dvh-4.5rem)] min-h-[580px] flex flex-col items-center justify-center gap-4 px-4"
        style={{ backgroundColor: loadingTheme.roomBackdropHex }}
      >
        <div className="w-10 h-10 rounded-full border-2 border-[var(--mauve-300)] border-t-[var(--plum-900)] animate-spin" />
        <p className="font-display text-2xl text-[var(--plum-900)]">
          Entering this reality…
        </p>
      </section>
    );
  }

  if (error || !bundle) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <div className="pastel-glass-strong rounded-3xl p-8 space-y-4">
          <AlertCircle className="w-8 h-8 text-[#8c324a] mx-auto" aria-hidden="true" />
          <h1 className="text-3xl font-semibold">Storyline unavailable</h1>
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
  const roomTheme = getRealityVisualTheme(reality.accent_theme);

  return (
    <div className="relative h-[calc(100dvh-4.5rem)] min-h-[580px] overflow-hidden">
      {/* Immersive 3D Reality Conversation Room Backdrop */}
      <RealityRoomCanvas
        accentTheme={reality.accent_theme}
        isThinking={sending || regeneratingStory || branching}
        fadeFromTransition={Boolean(roomState?.fromTransition)}
      />

      <div
        className={`relative z-10 h-full max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col transition-opacity duration-700 ease-out ${
          roomRevealed ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Top Story Context & Crossroads Return Header */}
        <header
          className="rounded-3xl p-4 sm:p-5 mb-4 space-y-3 backdrop-blur-xl border shadow-[0_14px_38px_-18px_rgba(36,20,39,0.16)]"
          style={{
            backgroundColor: 'rgba(250, 247, 242, 0.78)',
            borderColor: roomTheme.badgeBorder,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to={`/explore/session/${session.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/75 hover:bg-white border border-[var(--border-subtle)] text-xs sm:text-sm font-semibold text-[var(--plum-800)] hover:text-[var(--plum-950)] no-underline min-h-[38px] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Return to Crossroads</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleToggleSave}
                aria-pressed={Boolean(reality.is_saved)}
                className="btn-ghost-mauve !min-h-[38px] !py-1.5 !px-3.5 text-xs"
              >
                {reality.is_saved ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save Reality</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={regeneratingStory}
                onClick={() => setConfirmRegenOpen(true)}
                className="btn-ghost-mauve !min-h-[38px] !py-1.5 !px-3.5 text-xs"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${regeneratingStory ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{regeneratingStory ? 'Reimagining…' : 'Regenerate This Story'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-[0.15em] text-[var(--plum-800)] border"
                style={{
                  backgroundColor: roomTheme.badgeBg,
                  borderColor: roomTheme.badgeBorder,
                }}
              >
                Reality {String(reality.reality_number).padStart(2, '0')}
              </span>
              {conversation.parent_conversation_id && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--pastel-mint)] text-[11px] font-semibold text-[var(--plum-900)]">
                  <GitBranch className="w-3 h-3" aria-hidden="true" />
                  Branched Timeline
                </span>
              )}
              <span className="text-xs text-[var(--mauve-600)]">
                Story v{conversation.version_number}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold text-[var(--plum-950)] leading-tight">
              {reality.title}
            </h1>
            <p className="text-xs text-[var(--plum-700)] line-clamp-1">
              <span className="font-semibold text-[var(--mauve-600)]">Origin:</span> “{session.original_prompt}”
            </p>
          </div>

          {/* Reality Version & Branch Navigation */}
          {(sibling_versions.length > 1 || parent_conversation || branches.length > 0) && (
            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs">
              {parent_conversation && (
                <Link
                  to={`/story/${parent_conversation.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 border border-[var(--border-subtle)] text-[var(--plum-800)] hover:bg-white no-underline font-medium"
                >
                  <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                  <span>Parent Storyline</span>
                </Link>
              )}

              {sibling_versions.length > 1 &&
                sibling_versions.map((ver) => (
                  <Link
                    key={ver.id}
                    to={`/story/${ver.id}`}
                    className={`inline-flex items-center px-3 py-1.5 rounded-full font-medium no-underline transition-colors ${
                      ver.id === conversation.id
                        ? 'bg-[var(--plum-900)] text-[#fff9f5]'
                        : 'bg-white/75 text-[var(--plum-700)] border border-[var(--border-subtle)] hover:bg-white'
                    }`}
                  >
                    Interpretation {ver.version_number}
                  </Link>
                ))}

              {branches.map((b) => (
                <Link
                  key={b.id}
                  to={`/story/${b.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--pastel-mint)]/85 border border-[var(--border-subtle)] text-[var(--plum-900)] hover:bg-[var(--pastel-mint)] no-underline font-medium"
                >
                  <GitBranch className="w-3 h-3" aria-hidden="true" />
                  <span>Branch: {b.branch_label || 'Alternate turn'}</span>
                </Link>
              ))}
            </div>
          )}
        </header>

        {/* Scrollable Conversation Thread blending over the 3D Room */}
        <div
          className="flex-1 overflow-y-auto pr-1 space-y-4 pb-4"
          aria-live="polite"
          aria-relevant="additions"
        >
          {messages.map((msg, index) => {
            const isUser = msg.role === 'user';
            const isPending = msg.id.startsWith('pending-');

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`group relative max-w-[92%] sm:max-w-[82%] rounded-3xl px-5 py-4 sm:px-6 sm:py-5 backdrop-blur-xl transition-colors ${
                    isUser
                      ? 'bg-[rgba(51,31,54,0.92)] text-[#FAF7F2] rounded-tr-md shadow-[0_12px_28px_-14px_rgba(36,20,39,0.35)]'
                      : 'bg-[rgba(255,252,249,0.82)] border border-white/70 text-[var(--plum-950)] rounded-tl-md shadow-[0_14px_34px_-16px_rgba(36,20,39,0.14)]'
                  }`}
                >
                  {!isUser && index === 0 && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--mauve-600)] mb-2">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{conversation.parent_conversation_id ? 'Branched Reality' : 'Opening Moment'}</span>
                    </div>
                  )}

                  <div className="space-y-3 text-[15px] sm:text-base leading-[1.72] whitespace-pre-wrap">
                    {msg.content}
                  </div>

                  {!isPending && (
                    <div className={`mt-3 flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setBranchTargetMsg(msg);
                          setBranchPrompt('');
                          setBranchError(null);
                        }}
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold rounded-full px-2.5 py-1 transition-colors cursor-pointer ${
                          isUser
                            ? 'bg-white/15 hover:bg-white/25 text-[#FAF7F2]'
                            : 'bg-[var(--pastel-lavender)]/75 hover:bg-[var(--pastel-lavender)] text-[var(--plum-800)]'
                        }`}
                      >
                        <GitBranch className="w-3 h-3" aria-hidden="true" />
                        <span>Branch from here</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-start">
              <div
                role="status"
                className="rounded-3xl rounded-tl-md px-5 py-4 bg-[rgba(255,252,249,0.82)] backdrop-blur-xl border border-white/70 shadow-sm flex items-center gap-3 text-sm text-[var(--plum-700)]"
              >
                <span
                  className="inline-block w-4 h-4 rounded-full border-2 border-[var(--mauve-300)] border-t-[var(--plum-900)] animate-spin"
                  aria-hidden="true"
                />
                <span>The alternate timeline is unfolding…</span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Translucent Story Composer */}
        <div className="pt-2 shrink-0">
          {sendError && (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-2xl bg-[#fde2e4]/95 border border-[#d68c9a] px-4 py-3 text-xs sm:text-sm text-[#5c1e2e] shadow-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{sendError}</span>
            </div>
          )}

          <form
            ref={formRef}
            onSubmit={handleSendMessage}
            className="rounded-3xl p-3 sm:p-4 backdrop-blur-xl border shadow-[0_18px_44px_-18px_rgba(36,20,39,0.2)] flex items-end gap-3"
            style={{
              backgroundColor: 'rgba(250, 247, 242, 0.85)',
              borderColor: roomTheme.badgeBorder,
            }}
          >
            <div className="flex-1">
              <label htmlFor={composerId} className="visually-hidden">
                Respond to this reality or guide what happens next
              </label>
              <textarea
                ref={composerRef}
                id={composerId}
                name="message"
                rows={2}
                maxLength={1500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder="Continue the storyline, ask a question, or explore a what-if…"
                disabled={sending}
                className="w-full bg-white/85 rounded-2xl border border-[var(--border-subtle)] px-4 py-2.5 text-[15px] sm:text-base text-[var(--plum-950)] placeholder:text-[var(--mauve-500)] focus:bg-white resize-none leading-relaxed max-h-40"
              />
            </div>

            <button
              type="submit"
              disabled={sending || draft.trim().length === 0}
              aria-label="Send message"
              className="btn-plum !min-h-[48px] !px-5 shrink-0"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>

      {/* Confirmation Dialog for Story Regeneration (Action B) */}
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
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--mauve-600)]">
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              Split From This Moment
            </span>
            <h1 id={branchTitleId} className="text-2xl sm:text-3xl font-semibold text-[var(--plum-950)]">
              Create an alternate branch
            </h1>
          </div>

          {branchTargetMsg && (
            <div className="rounded-2xl bg-[var(--pastel-cream)] border border-[var(--border-subtle)] p-3.5 text-xs text-[var(--plum-700)] line-clamp-3">
              <span className="font-semibold text-[var(--plum-900)]">Branching after: </span>
              “{branchTargetMsg.content}”
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor={branchInputId} className="block text-sm font-semibold text-[var(--plum-900)]">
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
              className="w-full rounded-2xl bg-white border border-[var(--border-strong)] px-3.5 py-2.5 text-sm sm:text-base text-[var(--plum-950)] placeholder:text-[var(--mauve-500)]"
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
