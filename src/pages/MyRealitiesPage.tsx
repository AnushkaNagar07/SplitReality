import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  GitBranch,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ConversationRecord, RealityRecord, SavedRealityItem, SessionRecord } from '@shared/types';

type HistorySession = Omit<SessionRecord, 'realities'> & {
  realities: Array<RealityRecord & { conversations: ConversationRecord[] }>;
};

export function MyRealitiesPage() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<HistorySession[]>([]);
  const [savedRealities, setSavedRealities] = useState<SavedRealityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'saved' | 'branched'>('all');
  const [pendingDelete, setPendingDelete] = useState<{
    type: 'session' | 'saved';
    id: string;
    label: string;
  } | null>(null);

  const searchInputId = useId();

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getHistory();
      setSessions(data.sessions);
      setSavedRealities(data.savedRealities);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your realities.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'My Realities — SplitReality';
    loadHistory();
  }, [loadHistory, user?.id]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const matchesTab =
        activeTab === 'all' ||
        (activeTab === 'saved' && s.realities.some((r) => r.is_saved)) ||
        (activeTab === 'branched' &&
          s.realities.some((r) => r.conversations.some((c) => Boolean(c.parent_conversation_id))));

      if (!matchesTab) return false;
      if (!normalizedQuery) return true;

      if (s.original_prompt.toLowerCase().includes(normalizedQuery)) return true;
      return s.realities.some(
        (r) =>
          r.title.toLowerCase().includes(normalizedQuery) ||
          r.description.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [sessions, activeTab, normalizedQuery]);

  const filteredSaved = useMemo(() => {
    return savedRealities.filter((item) => {
      if (!normalizedQuery) return true;
      return (
        item.reality.title.toLowerCase().includes(normalizedQuery) ||
        item.reality.description.toLowerCase().includes(normalizedQuery) ||
        item.session.original_prompt.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [savedRealities, normalizedQuery]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);

    try {
      if (target.type === 'session') {
        await api.deleteReality({ sessionId: target.id });
      } else {
        await api.deleteReality({ realityId: target.id });
      }
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete item.');
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-2">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--mauve-600)]">
            Archive & Timelines
          </span>
          <h1 className="text-4xl sm:text-5xl font-semibold text-[var(--plum-950)]">
            My Realities
          </h1>
          <p className="text-sm sm:text-base text-[var(--plum-700)]">
            Revisit your original prompts, regenerated reality sets, saved worlds, and branched stories.
          </p>
        </div>

        <Link to="/explore" className="btn-plum self-start sm:self-auto">
          <span>New What-If</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>

      {!user && (
        <div className="pastel-glass rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--plum-950)]">
              Exploring as a Guest
            </p>
            <p className="text-xs sm:text-sm text-[var(--plum-700)]">
              Your temporary exploration is active in this browser. Sign in or create an account to keep your timelines permanently synced.
            </p>
          </div>
          <Link to="/profile" className="btn-ghost-mauve text-xs shrink-0">
            Save Account & Sync
          </Link>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <search className="flex-1 max-w-md">
          <form onSubmit={(e) => e.preventDefault()} className="relative">
            <label htmlFor={searchInputId} className="visually-hidden">
              Search realities and prompts
            </label>
            <Search
              className="w-4 h-4 text-[var(--mauve-600)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts, titles, or themes…"
              className="w-full rounded-full bg-white/80 border border-[var(--border-subtle)] pl-11 pr-4 py-2.5 text-sm text-[var(--plum-950)] placeholder:text-[var(--mauve-500)] min-h-[44px]"
            />
          </form>
        </search>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter realities">
          {[
            { id: 'all', label: `All Sessions (${sessions.length})` },
            { id: 'saved', label: `Saved (${savedRealities.length})` },
            { id: 'branched', label: 'Branched Stories' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-colors min-h-[40px] ${
                activeTab === tab.id
                  ? 'bg-[var(--plum-900)] text-[#fff9f5]'
                  : 'bg-white/75 text-[var(--plum-700)] border border-[var(--border-subtle)] hover:bg-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl bg-[#fde2e4] border border-[#d68c9a] px-4 py-3 text-sm text-[#5c1e2e]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="pastel-glass rounded-3xl h-36 animate-pulse" />
          ))}
        </div>
      ) : activeTab === 'saved' ? (
        filteredSaved.length === 0 ? (
          <div className="pastel-glass-strong rounded-3xl p-10 text-center space-y-4">
            <Bookmark className="w-8 h-8 text-[var(--mauve-600)] mx-auto" aria-hidden="true" />
            <h2 className="text-3xl font-semibold">No saved realities yet</h2>
            <p className="text-sm text-[var(--plum-700)] max-w-md mx-auto">
              Bookmark any alternate reality while discovering possibilities or reading its storyline to keep it pinned here.
            </p>
            <Link to="/explore" className="btn-plum">
              Explore a Reality
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredSaved.map((item) => (
              <article
                key={item.saved_id}
                className={`accent-${item.reality.accent_theme} pastel-glass-strong rounded-3xl p-6 flex flex-col justify-between gap-5`}
                style={{
                  backgroundImage:
                    'linear-gradient(155deg, rgba(255,255,255,0.9) 0%, var(--card-tint) 125%)',
                }}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--mauve-600)]">
                      <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      Saved Reality
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDelete({
                          type: 'saved',
                          id: item.reality.id,
                          label: item.reality.title,
                        })
                      }
                      aria-label={`Remove ${item.reality.title} from saved realities`}
                      className="p-2 rounded-full hover:bg-white/75 text-[var(--mauve-600)] hover:text-[#7a3149] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--plum-950)]">
                    {item.reality.title}
                  </h2>
                  <p className="text-xs text-[var(--mauve-600)]">
                    Origin: “{item.session.original_prompt}”
                  </p>
                  <p className="text-sm text-[var(--plum-800)]">{item.reality.description}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link
                    to={`/explore/session/${item.session.id}`}
                    className="text-xs font-semibold text-[var(--plum-700)] hover:text-[var(--plum-950)]"
                  >
                    View all splits
                  </Link>
                  {item.latest_conversation ? (
                    <Link to={`/story/${item.latest_conversation.id}`} className="btn-plum !min-h-[40px] !py-1.5 !px-4 text-xs">
                      Continue Story →
                    </Link>
                  ) : (
                    <Link to={`/explore/session/${item.session.id}`} className="btn-plum !min-h-[40px] !py-1.5 !px-4 text-xs">
                      Open Reality →
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )
      ) : filteredSessions.length === 0 ? (
        <div className="pastel-glass-strong rounded-3xl p-10 text-center space-y-4">
          <Sparkles className="w-8 h-8 text-[var(--mauve-600)] mx-auto" aria-hidden="true" />
          <h2 className="text-3xl font-semibold">
            {normalizedQuery ? 'No matching timelines found' : 'No realities explored yet'}
          </h2>
          <p className="text-sm text-[var(--plum-700)] max-w-md mx-auto">
            {normalizedQuery
              ? 'Try another keyword or clear your search filter.'
              : 'Every timeline begins with a single question. Ask what if and watch the possibilities unfold.'}
          </p>
          <Link to="/explore" className="btn-plum">
            Ask What If →
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredSessions.map((sess) => {
            const versionsCount = new Set(sess.realities.map((r) => r.generation_version)).size;
            return (
              <article
                key={sess.id}
                className="pastel-glass-strong rounded-3xl p-6 sm:p-7 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mauve-600)]">
                      <span>{new Date(sess.created_at).toLocaleDateString()}</span>
                      {versionsCount > 1 && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--pastel-lavender)] text-[var(--plum-800)] font-medium">
                          {versionsCount} reality sets
                        </span>
                      )}
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--plum-950)]">
                      “{sess.original_prompt}”
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/explore/session/${sess.id}`}
                      className="btn-ghost-mauve !min-h-[38px] !py-1.5 !px-4 text-xs"
                    >
                      Open Reality Set
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDelete({
                          type: 'session',
                          id: sess.id,
                          label: sess.original_prompt,
                        })
                      }
                      aria-label={`Delete session ${sess.original_prompt}`}
                      className="p-2.5 rounded-full hover:bg-[#fde2e4] text-[var(--mauve-600)] hover:text-[#7a3149] cursor-pointer min-h-[38px] min-w-[38px]"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {sess.realities.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-2xl bg-white/75 border border-[var(--border-subtle)] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-[var(--mauve-600)]">
                          <span>
                            Set {r.generation_version} · Reality {String(r.reality_number).padStart(2, '0')}
                          </span>
                          {r.is_saved && (
                            <BookmarkCheck className="w-3.5 h-3.5 text-[var(--plum-900)]" aria-label="Saved" />
                          )}
                        </div>
                        <h3 className="text-xl font-semibold text-[var(--plum-950)]">{r.title}</h3>
                        <p className="text-xs text-[var(--plum-700)] line-clamp-2">{r.description}</p>
                      </div>

                      {r.conversations.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {r.conversations.map((c) => (
                            <Link
                              key={c.id}
                              to={`/story/${c.id}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--pastel-lavender)]/80 hover:bg-[var(--pastel-lavender)] text-xs font-medium text-[var(--plum-900)] no-underline"
                            >
                              {c.parent_conversation_id ? (
                                <GitBranch className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <MessageSquare className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>
                                {c.parent_conversation_id
                                  ? `Branch: ${c.branch_label || 'Alternate'}`
                                  : `Story v${c.version_number}`}
                              </span>
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        destructive
        title={
          pendingDelete?.type === 'session'
            ? 'Delete this reality session?'
            : 'Remove from Saved Realities?'
        }
        description={
          pendingDelete?.type === 'session'
            ? `This will permanently delete "${pendingDelete.label}" along with all generated realities, conversations, and branches inside it.`
            : `"${pendingDelete?.label}" will be removed from your Saved Realities list, while its session and story remain intact.`
        }
        confirmLabel={pendingDelete?.type === 'session' ? 'Delete Session' : 'Remove Saved'}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}
