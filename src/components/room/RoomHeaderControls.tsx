import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Eye,
  GitBranch,
  MessageSquareText,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';
import type { ConversationRecord } from '@shared/types';

interface RoomHeaderControlsProps {
  sessionId: string;
  isSaved: boolean;
  saving: boolean;
  regenerating: boolean;
  activeMode: 'immersive' | 'conversation';
  currentConversationId: string;
  parentConversation: ConversationRecord | null;
  siblingVersions: ConversationRecord[];
  branches: ConversationRecord[];
  onToggleSave: () => void;
  onToggleMode: () => void;
  onRequestRegenerate: () => void;
}

/**
 * Top utility controls overlay for both Immersive and Conversation modes:
 * - Return to Crossroads (top-left)
 * - Save Reality + compact three-dot secondary actions menu (top-right)
 */
export function RoomHeaderControls({
  sessionId,
  isSaved,
  saving,
  regenerating,
  activeMode,
  currentConversationId,
  parentConversation,
  siblingVersions,
  branches,
  onToggleSave,
  onToggleMode,
  onRequestRegenerate,
}: RoomHeaderControlsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const pillSurface =
    'inline-flex items-center gap-1.5 rounded-full bg-[#FAF7F2]/92 hover:bg-[#FAF7F2] backdrop-blur-md border border-white/75 text-[#352238] shadow-[0_6px_18px_-8px_rgba(36,20,39,0.22)] transition-all cursor-pointer font-medium';

  const hasHistoryNav =
    Boolean(parentConversation) || siblingVersions.length > 1 || branches.length > 0;

  return (
    <div className="relative z-30 flex items-center justify-between gap-2 px-3 sm:px-6 pt-3 sm:pt-4 shrink-0">
      <Link
        to={`/explore/session/${sessionId}`}
        className={`${pillSurface} px-3.5 sm:px-4 py-2 text-xs sm:text-sm no-underline min-h-[38px]`}
      >
        <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
        <span>Return to Crossroads</span>
      </Link>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={onToggleSave}
          aria-pressed={isSaved}
          className={`${pillSurface} px-3.5 sm:px-4 py-2 text-xs sm:text-sm min-h-[38px] disabled:opacity-60`}
        >
          {isSaved ? (
            <>
              <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <Bookmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Save Reality</span>
            </>
          )}
        </button>

        <div ref={menuWrapRef} className="relative">
          <button
            type="button"
            aria-label="More reality actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className={`${pillSurface} w-[38px] h-[38px] justify-center p-0`}
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Reality options"
              className="absolute right-0 mt-2 w-60 rounded-2xl bg-[#FAF7F2]/96 backdrop-blur-xl border border-[#352238]/12 shadow-[0_18px_44px_-16px_rgba(36,20,39,0.28)] py-1.5 text-left z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleMode();
                }}
                className="w-full px-4 py-2.5 text-xs sm:text-sm text-[#352238] hover:bg-[#352238]/[0.06] flex items-center gap-2.5 cursor-pointer font-medium"
              >
                {activeMode === 'immersive' ? (
                  <>
                    <MessageSquareText className="w-4 h-4 text-[var(--mauve-600)]" aria-hidden="true" />
                    <span>Conversation Panel View</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4 text-[var(--mauve-600)]" aria-hidden="true" />
                    <span>Immersive Reality View</span>
                  </>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={regenerating}
                onClick={() => {
                  setMenuOpen(false);
                  onRequestRegenerate();
                }}
                className="w-full px-4 py-2.5 text-xs sm:text-sm text-[#352238] hover:bg-[#352238]/[0.06] flex items-center gap-2.5 cursor-pointer font-medium disabled:opacity-55"
              >
                <RefreshCw
                  className={`w-4 h-4 text-[var(--mauve-600)] ${regenerating ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{regenerating ? 'Reimagining…' : 'Regenerate Story'}</span>
              </button>

              {hasHistoryNav && (
                <div className="mt-1 pt-1.5 border-t border-[#352238]/10 px-2 space-y-1">
                  <span className="block px-2 py-0.5 text-[11px] font-medium text-[var(--mauve-600)]">
                    Versions & Branches
                  </span>

                  {parentConversation && (
                    <Link
                      to={`/story/${parentConversation.id}`}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#352238] hover:bg-[#352238]/[0.06] no-underline"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Parent Storyline</span>
                    </Link>
                  )}

                  {siblingVersions.length > 1 &&
                    siblingVersions.map((ver) => (
                      <Link
                        key={ver.id}
                        to={`/story/${ver.id}`}
                        onClick={() => setMenuOpen(false)}
                        className={`flex items-center justify-between px-2.5 py-2 rounded-xl text-xs no-underline ${
                          ver.id === currentConversationId
                            ? 'bg-[#352238]/10 font-semibold text-[#352238]'
                            : 'text-[#352238]/85 hover:bg-[#352238]/[0.06]'
                        }`}
                      >
                        <span>Interpretation {ver.version_number}</span>
                        {ver.id === currentConversationId && (
                          <span className="text-[10px]">Active</span>
                        )}
                      </Link>
                    ))}

                  {branches.map((b) => (
                    <Link
                      key={b.id}
                      to={`/story/${b.id}`}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#352238] hover:bg-[#352238]/[0.06] no-underline"
                    >
                      <GitBranch className="w-3.5 h-3.5 shrink-0 text-[var(--mauve-600)]" aria-hidden="true" />
                      <span className="truncate">{b.branch_label || 'Alternate branch'}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
