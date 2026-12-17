import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Compass,
  Map as MapIcon,
  RefreshCw,
  RotateCcw,
  User,
  X,
} from 'lucide-react';
import { api, ApiClientError } from '@/lib/api';
import type { ConversationBundle, RealityRecord, SessionRecord } from '@shared/types';
import { CrossroadsScene } from '@/components/crossroads/CrossroadsScene';
import type { TravelerGender } from '@/components/crossroads/TravelerCharacter';
import { getPathColorSpec } from '@/components/crossroads/palette';
import { AtmosphereBackdrop } from '@/components/AtmosphereBackdrop';

const GENDER_STORAGE_KEY = 'splitreality_traveler_gender';

function readStoredGender(): TravelerGender {
  try {
    const val = localStorage.getItem(GENDER_STORAGE_KEY);
    return val === 'male' ? 'male' : 'female';
  } catch {
    return 'female';
  }
}

export function RealityDiscoveryPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [searchParams] = useSearchParams();
  const hideLabels = searchParams.get('hideLabels') === '1';
  const navigate = useNavigate();

  const [session, setSession] = useState<SessionRecord | null>(null);
  const [realities, setRealities] = useState<RealityRecord[]>([]);
  const [activeVersion, setActiveVersion] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [gender, setGender] = useState<TravelerGender>(readStoredGender);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [enteringRealityId, setEnteringRealityId] = useState<string | null>(null);
  const [skipTransitionToken, setSkipTransitionToken] = useState(0);
  const [transitionAwaitingData, setTransitionAwaitingData] = useState(false);
  const [exploreMenuOpen, setExploreMenuOpen] = useState(false);
  const [resetCameraToken, setResetCameraToken] = useState(0);

  const transitionGoalRef = useRef<{
    reality: RealityRecord;
    walkDone: boolean;
    bundle: ConversationBundle | null;
  } | null>(null);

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
    document.title = 'Reality Crossroads — SplitReality';
    loadSession();
  }, [loadSession]);

  const handleGenderChange = (next: TravelerGender) => {
    setGender(next);
    try {
      localStorage.setItem(GENDER_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
  };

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

  useEffect(() => {
    setHoveredId(null);
    setSelectedId(null);
  }, [activeVersion]);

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

  useEffect(() => {
    return () => {
      transitionGoalRef.current = null;
    };
  }, []);

  const tryFinishTransition = useCallback(() => {
    const goal = transitionGoalRef.current;
    if (!goal || !goal.walkDone || !goal.bundle) return;
    const { reality, bundle } = goal;
    transitionGoalRef.current = null;
    setTransitionAwaitingData(false);
    navigate(`/story/${bundle.conversation.id}`, {
      state: {
        fromTransition: true,
        accentTheme: reality.accent_theme,
        characterGender: gender,
        preloadedBundle: bundle,
      },
    });
  }, [navigate, gender]);

  const handleEnterReality = async (reality: RealityRecord) => {
    if (enteringRealityId || transitionGoalRef.current) return;
    setEnteringRealityId(reality.id);
    setSelectedId(null);
    setHoveredId(null);
    setExploreMenuOpen(false);
    setError(null);
    setTransitionAwaitingData(false);
    transitionGoalRef.current = {
      reality,
      walkDone: false,
      bundle: null,
    };

    try {
      const bundle = await api.openConversation(reality.id);
      if (transitionGoalRef.current && transitionGoalRef.current.reality.id === reality.id) {
        transitionGoalRef.current.bundle = bundle;
        setTransitionAwaitingData(false);
        tryFinishTransition();
      }
    } catch (err) {
      transitionGoalRef.current = null;
      setEnteringRealityId(null);
      setTransitionAwaitingData(false);
      setError(err instanceof Error ? err.message : 'Unable to open this storyline.');
    }
  };

  const handleWalkComplete = useCallback(
    (reality: RealityRecord) => {
      if (transitionGoalRef.current && transitionGoalRef.current.reality.id === reality.id) {
        transitionGoalRef.current.walkDone = true;
        if (!transitionGoalRef.current.bundle) {
          setTransitionAwaitingData(true);
        }
        tryFinishTransition();
      }
    },
    [tryFinishTransition]
  );

  const handleSkipTransition = () => {
    if (!enteringRealityId || !transitionGoalRef.current) return;
    setSkipTransitionToken((n) => n + 1);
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
      <section className="relative h-[calc(100dvh-4.5rem)] flex flex-col items-center justify-center gap-4 px-4 bg-[#FAF7F2] overflow-hidden">
        <AtmosphereBackdrop variant="crossroads-loading" className="absolute inset-0 z-0" />
        <div className="relative z-10 flex flex-col items-center gap-3.5 px-7 py-5 rounded-3xl bg-[rgba(250,247,242,0.88)] backdrop-blur-md border border-[rgba(53,34,56,0.11)] shadow-[0_18px_44px_-22px_rgba(53,34,56,0.14)]">
          <div className="w-10 h-10 rounded-full border-2 border-[var(--mauve-300)] border-t-[var(--plum-900)] animate-spin" />
          <p className="font-display text-2xl text-[var(--plum-950)]">
            Shaping the crossroads…
          </p>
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
    <section className="relative w-full h-[calc(100dvh-4.5rem)] min-h-[580px] overflow-hidden bg-[#FAF7F2]">
      {/* Interactive 3D Crossroads Dreamscape */}
      <CrossroadsScene
        realities={visibleRealities}
        gender={gender}
        hoveredId={hoveredId}
        selectedId={selectedId}
        enteringRealityId={enteringRealityId}
        savingId={savingId}
        resetCameraToken={resetCameraToken}
        skipTransitionToken={skipTransitionToken}
        transitionAwaitingData={transitionAwaitingData}
        hideLabels={hideLabels}
        onHoverChange={setHoveredId}
        onSelectReality={(reality) =>
          setSelectedId((prev) => (!reality ? null : prev === reality.id ? null : reality.id))
        }
        onEnterReality={handleEnterReality}
        onToggleSave={handleToggleSave}
        onWalkComplete={handleWalkComplete}
      />

      {/* Minimal Top HUD */}
      <div
        aria-hidden={Boolean(enteringRealityId)}
        className={`pointer-events-none absolute top-0 inset-x-0 z-20 p-3 sm:p-5 flex flex-col gap-2.5 transition-opacity duration-500 ${
          enteringRealityId ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="max-w-7xl w-full mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div
            className={`flex flex-wrap items-center gap-2 ${
              enteringRealityId ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/78 backdrop-blur-md border border-[var(--border-subtle)] text-xs sm:text-sm font-medium text-[var(--plum-800)] hover:bg-white no-underline shadow-sm min-h-[40px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Prompt</span>
            </Link>

            {session && (
              <div className="hidden md:flex items-center gap-2 max-w-xs lg:max-w-sm px-4 py-2 rounded-full bg-white/74 backdrop-blur-md border border-[var(--border-subtle)] text-xs text-[var(--plum-800)] shadow-sm">
                <Compass className="w-3.5 h-3.5 text-[var(--mauve-600)] shrink-0" aria-hidden="true" />
                <span className="truncate">“{session.original_prompt}”</span>
              </div>
            )}
          </div>

          <div
            className={`flex flex-wrap items-center gap-2 ${
              enteringRealityId ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            {/* Male / Female Traveler Toggle */}
            <div
              role="group"
              aria-label="Choose traveler appearance"
              className="inline-flex items-center p-1 rounded-full bg-white/80 backdrop-blur-md border border-[var(--border-subtle)] shadow-sm"
            >
              {(['female', 'male'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={gender === option}
                  onClick={() => handleGenderChange(option)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer min-h-[32px] ${
                    gender === option
                      ? 'bg-[var(--plum-900)] text-[#FAF7F2]'
                      : 'text-[var(--plum-700)] hover:text-[var(--plum-950)]'
                  }`}
                >
                  <User className="w-3 h-3" aria-hidden="true" />
                  <span>{option}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setResetCameraToken((n) => n + 1)}
              aria-label="Reset camera view"
              title="Reset camera view"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/80 backdrop-blur-md border border-[var(--border-subtle)] text-xs font-semibold text-[var(--plum-900)] hover:bg-white shadow-sm cursor-pointer min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Reset View</span>
            </button>

            {versions.length > 1 && (
              <div
                role="tablist"
                aria-label="Reality generation sets"
                className="hidden sm:inline-flex items-center p-1 rounded-full bg-white/80 backdrop-blur-md border border-[var(--border-subtle)] shadow-sm gap-1"
              >
                {versions.map((ver) => (
                  <button
                    key={ver}
                    type="button"
                    role="tab"
                    aria-selected={ver === activeVersion}
                    onClick={() => setActiveVersion(ver)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors min-h-[32px] ${
                      ver === activeVersion
                        ? 'bg-[var(--plum-900)] text-[#FAF7F2]'
                        : 'text-[var(--plum-700)] hover:bg-white'
                    }`}
                  >
                    Set {ver}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleRegenerateRealities}
              disabled={regenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/80 backdrop-blur-md border border-[var(--border-subtle)] text-xs font-semibold text-[var(--plum-900)] hover:bg-white shadow-sm cursor-pointer disabled:opacity-50 min-h-[40px]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">
                {regenerating ? 'Splitting…' : 'New Branches'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExploreMenuOpen((v) => !v)}
              aria-expanded={exploreMenuOpen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--plum-900)] text-[#FAF7F2] border border-[var(--plum-950)] text-xs font-semibold hover:bg-[var(--plum-950)] shadow-sm cursor-pointer min-h-[40px]"
            >
              <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Explore Paths</span>
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="pointer-events-auto max-w-xl mx-auto flex items-start gap-2 rounded-2xl bg-[#fde2e4]/95 border border-[#d68c9a] px-4 py-2.5 text-xs sm:text-sm text-[#5c1e2e] shadow-sm"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Subtle Ambient Guidance Hint (top-left below header or bottom-right, never covering character) */}
      <div
        aria-hidden={Boolean(enteringRealityId)}
        className={`pointer-events-none fixed sm:absolute bottom-3 right-3 z-20 hidden sm:block transition-opacity duration-500 ${
          enteringRealityId ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span className="px-3.5 py-1.5 rounded-full bg-white/70 backdrop-blur-md border border-[var(--border-subtle)] text-[11px] text-[var(--plum-700)] shadow-sm">
          Drag to orbit · Scroll to zoom · Hover or tap a label
        </span>
      </div>

      {/* Discreet Skip Control During Reality Transition */}
      {enteringRealityId && (
        <div className="fixed sm:absolute bottom-4 right-4 z-40">
          <button
            type="button"
            onClick={handleSkipTransition}
            aria-label="Skip reality transition"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/78 hover:bg-white backdrop-blur-md border border-[var(--border-subtle)] text-xs font-medium text-[var(--plum-800)] shadow-sm transition-colors cursor-pointer min-h-[36px]"
          >
            <span>Skip</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Collapsible Explore Paths Menu */}
      {exploreMenuOpen && (
        <aside
          aria-label="Explore split reality paths"
          className="absolute inset-y-0 right-0 z-40 w-full max-w-md bg-[rgba(250,247,242,0.95)] backdrop-blur-xl border-l border-[var(--border-subtle)] shadow-2xl p-5 sm:p-6 overflow-y-auto space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--mauve-600)]">
                Set {activeVersion} · {visibleRealities.length} Paths
              </span>
              <h2 className="text-2xl font-semibold text-[var(--plum-950)]">Explore Paths</h2>
            </div>
            <button
              type="button"
              onClick={() => setExploreMenuOpen(false)}
              aria-label="Close Explore Paths menu"
              className="w-10 h-10 rounded-full bg-white border border-[var(--border-subtle)] inline-flex items-center justify-center text-[var(--plum-900)] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {session && (
            <p className="text-xs text-[var(--plum-700)] rounded-2xl bg-white/80 border border-[var(--border-subtle)] px-3.5 py-2.5">
              <strong className="text-[var(--plum-900)]">Origin:</strong> “{session.original_prompt}”
            </p>
          )}

          {versions.length > 1 && (
            <div className="flex flex-wrap gap-1.5 sm:hidden" role="tablist" aria-label="Reality sets">
              {versions.map((ver) => (
                <button
                  key={ver}
                  type="button"
                  role="tab"
                  aria-selected={ver === activeVersion}
                  onClick={() => setActiveVersion(ver)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                    ver === activeVersion
                      ? 'bg-[var(--plum-900)] text-[#FAF7F2]'
                      : 'bg-white text-[var(--plum-700)] border border-[var(--border-subtle)]'
                  }`}
                >
                  Set {ver}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-4">
            {visibleRealities.map((reality, idx) => {
              const colorSpec = getPathColorSpec(idx, visibleRealities.length);
              return (
                <div
                  key={reality.id}
                  onMouseEnter={() => setHoveredId(reality.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className="rounded-2xl p-4 border bg-white/82 space-y-2.5 transition-shadow hover:shadow-md"
                  style={{ borderColor: colorSpec.badgeBorder }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--mauve-600)]">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/10"
                        style={{ backgroundColor: colorSpec.roadHex }}
                        aria-hidden="true"
                      />
                      Path {String(reality.reality_number).padStart(2, '0')} · {colorSpec.name}
                    </span>
                    <button
                      type="button"
                      disabled={savingId === reality.id}
                      onClick={() => handleToggleSave(reality)}
                      className="text-xs font-medium text-[var(--plum-700)] hover:text-[var(--plum-950)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {reality.is_saved ? (
                        <>
                          <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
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
                  <h3 className="text-xl font-semibold text-[var(--plum-950)]">{reality.title}</h3>
                  <p className="text-xs font-medium text-[var(--mauve-600)]">{reality.narrative_direction}</p>
                  <p className="text-xs text-[var(--plum-800)] leading-relaxed">{reality.description}</p>
                  <div className="pt-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--mauve-600)]">
                      {reality.active_conversation_id ? 'Story in progress' : 'Fresh timeline'}
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(enteringRealityId)}
                      onClick={() => handleEnterReality(reality)}
                      className="btn-plum !min-h-[38px] !py-1.5 !px-4 text-xs"
                    >
                      <span>{reality.active_conversation_id ? 'Continue' : 'Walk Path'}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </section>
  );
}
