import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, AlertCircle, Sparkles } from 'lucide-react';
import { api, ApiClientError } from '@/lib/api';
import { AtmosphereBackdrop } from '@/components/AtmosphereBackdrop';

const SUGGESTIONS = [
  'What if I scored 9 CGPA?',
  'What if they said yes?',
  'What if I took the other opportunity?',
  'What if Ronaldo won the World Cup?',
];

const MAX_CHARS = 600;

export function ExplorePage() {
  const [searchParams] = useSearchParams();
  const initialPrompt = searchParams.get('prompt') || '';
  const [prompt, setPrompt] = useState(initialPrompt);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const inputId = useId();
  const helpId = useId();
  const errorId = useId();

  useEffect(() => {
    document.title = 'Explore a Reality — SplitReality';
  }, []);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  const trimmed = prompt.trim();
  const remaining = MAX_CHARS - prompt.length;
  const validationError =
    touched && trimmed.length === 0
      ? 'Please enter a moment, decision, or what-if scenario to begin.'
      : touched && trimmed.length < 4
        ? 'Please write at least 4 characters so the universe has enough context.'
        : prompt.length > MAX_CHARS
          ? `Please keep your scenario within ${MAX_CHARS} characters.`
          : null;

  const activeError = error || validationError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);

    if (trimmed.length < 4 || prompt.length > MAX_CHARS) {
      textareaRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.generateRealities(trimmed);
      navigate(`/explore/session/${result.session.id}`);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'AI_CREDENTIALS_MISSING') {
        setError(
          'AI reality generation requires a server-side OPENAI_API_KEY in .env. Add your key and restart the server to generate live alternate realities.'
        );
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Unable to split this reality right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // IME-safe Enter-to-submit (Shift+Enter inserts newline)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      formRef.current?.requestSubmit();
    }
  };

  return (
    <section className="theme-editorial relative min-h-[calc(100dvh-4.5rem)] overflow-hidden">
      <AtmosphereBackdrop variant="explore" className="absolute inset-0 z-0" />

      <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-20 space-y-10">
        <div className="text-center space-y-4">
          <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#FAF7F2]/92 border border-[var(--border-subtle)] shadow-xs text-xs font-medium tracking-[0.03em] text-[var(--mauve-600)]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Reality threshold
          </span>
          <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-medium leading-[1.15] text-[var(--plum-950)]">
            Every reality starts somewhere.
          </h1>
          <p className="text-base sm:text-lg text-[var(--plum-700)] max-w-xl mx-auto leading-relaxed">
            Share a turning point, a road not taken, or a simple curiosity to see where another choice leads.
          </p>
        </div>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="rounded-3xl p-6 sm:p-8 space-y-5 border border-[var(--border-subtle)] shadow-[0_24px_60px_-24px_rgba(53,34,56,0.14)] bg-[#FAF7F2]/95"
        >
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={inputId} className="text-sm font-medium text-[var(--plum-900)]">
                Your moment or question
              </label>
              <span
                id={helpId}
                className={`text-xs font-medium ${
                  remaining < 40 ? 'text-[#8c324a]' : 'text-[var(--mauve-600)]'
                }`}
              >
                {prompt.length} / {MAX_CHARS}
              </span>
            </div>

            <textarea
              ref={textareaRef}
              id={inputId}
              name="prompt"
              rows={4}
              maxLength={MAX_CHARS}
              required
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                if (error) setError(null);
              }}
              onBlur={() => setTouched(true)}
              onKeyDown={handleKeyDown}
              placeholder="What if...?"
              aria-invalid={Boolean(activeError)}
              aria-describedby={activeError ? `${helpId} ${errorId}` : helpId}
              disabled={submitting}
              className="w-full rounded-2xl bg-white/92 border border-[var(--border-strong)] px-4 py-3.5 text-base sm:text-lg text-[var(--plum-950)] placeholder:text-[var(--mauve-500)] focus:bg-white resize-y min-h-[130px] leading-relaxed shadow-[inset_0_1px_2px_rgba(53,34,56,0.04)]"
            />

            <p className="text-xs text-[var(--mauve-600)]">
              Press <kbd className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[var(--border-subtle)] font-sans">Enter</kbd> to split this reality, or{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[var(--border-subtle)] font-sans">Shift + Enter</kbd> for a new line.
            </p>
          </div>

          {activeError && (
            <div
              id={errorId}
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl bg-[#FADADD]/90 border border-[#d98c9d] px-4 py-3 text-sm text-[#5c1e2e]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
            <span className="text-xs text-[var(--mauve-600)]">
              Any topic, memory, decision, or wild hypothetical works.
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="btn-plum w-full sm:w-auto px-7"
            >
              {submitting ? (
                <>
                  <span
                    className="inline-block w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin"
                    aria-hidden="true"
                  />
                  <span>Splitting this moment…</span>
                </>
              ) : (
                <>
                  <span>Split This Reality</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </form>

        <div className="space-y-3">
          <p className="text-xs font-medium tracking-[0.03em] text-[var(--mauve-600)] text-center">
            Or start with a familiar moment
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            {SUGGESTIONS.map((item) => (
              <button
                key={item}
                type="button"
                disabled={submitting}
                onClick={() => {
                  setPrompt(item);
                  setError(null);
                  textareaRef.current?.focus();
                }}
                className="px-4 py-2.5 rounded-full bg-[#FAF7F2]/88 hover:bg-white border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-sm text-[var(--plum-800)] shadow-xs transition-all duration-200 hover:-translate-y-0.5 cursor-pointer min-h-[42px]"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
