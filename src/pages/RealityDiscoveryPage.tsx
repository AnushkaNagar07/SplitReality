import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  RefreshCw,
} from 'lucide-react';
import { api, ApiClientError } from '@/lib/api';
import type { RealityRecord, SessionRecord } from '@shared/types';

export function RealityDiscoveryPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  const [session, setSession] = useState<SessionRecord | null>(null);
  const [realities, setRealities] = useState<RealityRecord[]>([]);
  const [activeVersion, setActiveVersion] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSession(sessionId);
      setSession(data.session);
      setRealities(data.realities);
      const maxVer = data.realities.reduce((m, r) => Math.max(m, r.generation_version), 1);
      setActiveVersion(maxVer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load alternate realities.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    document.title = 'Your Reality Has Split — SplitReality';
    loadSession();
  }, [loadSession]);

  const versions = useMemo(() => {
    const set = new Set(realities.map((r) => r.generation_version));
    return Array.from(set).sort((a, b) => b - a);
  }, [realities]);

  const visibleRealities = useMemo(
    () =>
      realities
        .filter((r) => r.generation_version === activeVersion)
        .sort((a, b) => a.reality_number - b.reality_number),
    [realities, activeVersion]
  );

  const handleRegenerateRealities = async () => {
    if (!sessionId) return;
    setRegenerating(true);
    setError(null);
    try {
      const updated = await api.regenerateRealities(sessionId);
      setSession(updated.session);
      setRealities(updated.allRealities);
      const maxVer = updated.allRealities.reduce((m, r) => Math.max(m, r.generation_version), 1);
      setActiveVersion(maxVer);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to regenerate fresh realities. Your existing realities remain preserved.'
      );
    } finally {
      setRegenerating(false);
    }
  };

  const handleEnterReality = async (reality: RealityRecord) => {
    setOpeningId(reality.id);
    setError(null);
    try {
      const bundle = await api.openConversation(reality.id);
      navigate(`/story/${bundle.conversation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open this storyline.');
      setOpeningId(null);
    }
  };

  const handleToggleSave = async (reality: RealityRecord) => {
    setSavingId(reality.id);
    try {
      if (reality.is_saved) {
        await api.deleteReality({ realityId: reality.id });
      } else {
        await api.saveReality(reality.id);
      }
      setRealities((prev) =>
        prev.map((r) => (r.id === reality.id ? { ...r, is_saved: !reality.is_saved } : r))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update saved status.');
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 space-y-6">
        <div className="h-10 w-72 rounded-2xl bg-white/60 animate-pulse mx-auto" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="pastel-glass rounded-3xl h-64 animate-pulse" />
          ))}
        </div>
      </section>
    );
  }

  if (error && !session) {
    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <div className="pastel-glass-strong rounded-3xl p-8 space-y-4">
          <AlertCircle className="w-8 h-8 text-[#8c324a] mx-auto" aria-hidden="true" />
          <h1 className="text-3xl font-semibold">Reality not reachable</h1>
          <p className="text-sm text-[var(--plum-700)]">{error}</p>
          <Link to="/explore" className="btn-plum">
            Start a new What-If
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/explore"
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--plum-700)] hover:text-[var(--plum-950)] no-underline min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>New Prompt</span>
        </Link>

        <button
          type="button"
          onClick={handleRegenerateRealities}
          disabled={regenerating}
          className="btn-ghost-mauve"
        >
          <RefreshCw
            className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{regenerating ? 'Generating new branches…' : 'Regenerate Realities'}</span>
        </button>
      </div>

      <div className="text-center max-w-3xl mx-auto space-y-3">
        <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--mauve-600)]">
          Alternate Timelines Discovered
        </span>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold text-[var(--plum-950)]">
          Your reality has split.
        </h1>
        {session && (
          <div className="inline-block rounded-2xl bg-white/75 border border-[var(--border-subtle)] px-5 py-2.5 text-sm sm:text-base text-[var(--plum-800)]">
            <span className="font-semibold text-[var(--mauve-600)] mr-2">Origin:</span>
            “{session.original_prompt}”
          </div>
        )}
      </div>

      {versions.length > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-2" role="tablist" aria-label="Reality generation versions">
          {versions.map((ver) => (
            <button
              key={ver}
              type="button"
              role="tab"
              aria-selected={ver === activeVersion}
              onClick={() => setActiveVersion(ver)}
              className={`px-4 py-2 rounded-full text-xs font-semibold tracking-wide cursor-pointer transition-colors min-h-[38px] ${
                ver === activeVersion
                  ? 'bg-[var(--plum-900)] text-[#fff9f5]'
                  : 'bg-white/70 text-[var(--plum-700)] border border-[var(--border-subtle)] hover:bg-white'
              }`}
            >
              Set {ver} {ver === versions[0] ? '(Latest)' : ''}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="max-w-2xl mx-auto flex items-start gap-2.5 rounded-2xl bg-[#fde2e4] border border-[#d68c9a] px-4 py-3 text-sm text-[#5c1e2e]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {visibleRealities.map((reality) => (
          <article
            key={reality.id}
            className={`accent-${reality.accent_theme} pastel-glass-strong rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6 transition-transform duration-300 hover:-translate-y-1`}
            style={{
              backgroundImage:
                'linear-gradient(155deg, rgba(255,255,255,0.9) 0%, var(--card-tint) 120%)',
            }}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/85 border border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--plum-700)]">
                  Reality {String(reality.reality_number).padStart(2, '0')}
                </span>

                <button
                  type="button"
                  disabled={savingId === reality.id}
                  onClick={() => handleToggleSave(reality)}
                  aria-label={reality.is_saved ? `Remove ${reality.title} from saved realities` : `Save ${reality.title}`}
                  aria-pressed={Boolean(reality.is_saved)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/75 hover:bg-white border border-[var(--border-subtle)] text-xs font-medium text-[var(--plum-800)] cursor-pointer min-h-[36px]"
                >
                  {reality.is_saved ? (
                    <>
                      <BookmarkCheck className="w-3.5 h-3.5 text-[var(--plum-900)]" aria-hidden="true" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save</span>
                    </>
                  )}
                </button>
              </div>

              <div>
                <h2 className="text-3xl sm:text-4xl font-semibold text-[var(--plum-950)] leading-tight">
                  {reality.title}
                </h2>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--mauve-600)] mt-2">
                  {reality.narrative_direction}
                </p>
              </div>

              <p className="text-sm sm:text-base text-[var(--plum-800)] leading-relaxed">
                {reality.description}
              </p>

              <div className="rounded-2xl bg-white/70 border border-[var(--border-subtle)] p-4 text-xs sm:text-sm text-[var(--plum-700)] italic leading-relaxed line-clamp-3">
                “{reality.opening_scene}”
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between gap-4">
              <span className="text-xs text-[var(--mauve-600)]">
                {reality.active_conversation_id ? 'Story in progress' : 'Fresh timeline'}
              </span>
              <button
                type="button"
                disabled={openingId === reality.id}
                onClick={() => handleEnterReality(reality)}
                className="btn-plum"
              >
                <span>
                  {openingId === reality.id
                    ? 'Entering…'
                    : reality.active_conversation_id
                      ? 'Continue Reality'
                      : 'Enter Reality'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
