import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, GitBranch, Sparkles, Compass } from 'lucide-react';
import { DimensionalCanvas } from '@/components/DimensionalCanvas';

gsap.registerPlugin(ScrollTrigger);

const EXPERIENCE_OPTIONS = [
  {
    id: 'yes',
    label: 'REALITY 01',
    title: 'The Unexpected Yes',
    tint: 'bg-[#fde2e4]/75 border-[#e598a6]/50',
    direction: 'An evening walk turns into an unplanned beginning.',
    snippet:
      'They pause at the edge of the courtyard, laugh softly, and say, "I was waiting for you to ask before the semester ended."',
  },
  {
    id: 'almost',
    label: 'REALITY 02',
    title: 'The Almost',
    tint: 'bg-[#bee1e6]/70 border-[#6ea9b4]/50',
    direction: 'Honesty reshapes the friendship into something deeper later.',
    snippet:
      '"Not right now," they say gently—yet three months later, at a late train platform, a second conversation changes everything.',
  },
  {
    id: 'twist',
    label: 'REALITY 03',
    title: 'The Plot Twist',
    tint: 'bg-[#e2ece9]/75 border-[#76a697]/50',
    direction: 'A surprising confession flips who had been waiting for whom.',
    snippet:
      'Before you finish the sentence, they open their notebook to show a folded note dated two weeks earlier with your name on it.',
  },
];

const SAMPLE_PROMPTS = [
  {
    prompt: 'What if they said yes?',
    subtitle: 'Explore an unspoken moment that tipped in your favor.',
    tag: 'Connection',
    accent: 'accent-blush',
  },
  {
    prompt: 'What if Ronaldo won the World Cup?',
    subtitle: 'Step inside the final whistle of an alternate football history.',
    tag: 'Turning Point',
    accent: 'accent-powder',
  },
  {
    prompt: 'What if you took the other opportunity?',
    subtitle: 'Follow the city, the craft, and the version of you that said yes.',
    tag: 'Crossroads',
    accent: 'accent-mint',
  },
];

export function LandingPage() {
  const pageRef = useRef<HTMLDivElement>(null);
  const scrollProgressRef = useRef(0);
  const [selectedPreview, setSelectedPreview] = useState(EXPERIENCE_OPTIONS[0].id);
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'SplitReality — One Moment, Infinite Realities';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const ctx = gsap.context(() => {
      // Track global scroll progress for the Three.js scene (reversible & lightweight)
      ScrollTrigger.create({
        trigger: pageRef.current,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
        onUpdate: (self) => {
          scrollProgressRef.current = self.progress;
        },
      });

      if (reduced) return;

      // Section 01: Hero entrance (subtle lift, stays readable)
      gsap.from('.hero-stagger', {
        y: 16,
        opacity: 0.65,
        duration: 0.7,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });

      // Section 02: Fracture split pathways driven by scroll progress (reversible)
      gsap.from('.fracture-card', {
        scrollTrigger: {
          trigger: '#section-fracture',
          start: 'top 88%',
          end: 'top 52%',
          scrub: 0.5,
        },
        y: 24,
        opacity: 0.75,
        scale: 0.97,
        stagger: 0.1,
      });

      gsap.from('.fracture-path-line', {
        scrollTrigger: {
          trigger: '#section-fracture',
          start: 'top 86%',
          end: 'top 48%',
          scrub: 0.5,
        },
        scaleX: 0.45,
        opacity: 0.6,
        transformOrigin: 'center center',
      });

      // Section 03: Experience preview entrance
      gsap.from('.experience-panel', {
        scrollTrigger: {
          trigger: '#section-experience',
          start: 'top 88%',
          end: 'top 52%',
          scrub: 0.5,
        },
        y: 26,
        opacity: 0.75,
      });

      // Section 04: Sample Realities staggered cards
      gsap.from('.sample-card', {
        scrollTrigger: {
          trigger: '#section-samples',
          start: 'top 88%',
          end: 'top 52%',
          scrub: 0.5,
        },
        y: 24,
        opacity: 0.75,
        stagger: 0.12,
      });

      // Section 05: Final CTA convergence
      gsap.from('.cta-converge', {
        scrollTrigger: {
          trigger: '#section-final-cta',
          start: 'top 88%',
          end: 'top 56%',
          scrub: 0.5,
        },
        scale: 0.96,
        y: 18,
        opacity: 0.8,
      });
    }, pageRef);

    return () => {
      ctx.revert();
    };
  }, []);

  const activeExperience =
    EXPERIENCE_OPTIONS.find((o) => o.id === selectedPreview) ?? EXPERIENCE_OPTIONS[0];

  return (
    <div ref={pageRef} className="relative">
      <DimensionalCanvas scrollProgressRef={scrollProgressRef} />

      <div className="relative z-10">
        {/* SECTION 01 — HERO */}
        <section
          id="section-hero"
          className="min-h-[calc(100dvh-4.5rem)] flex items-center justify-center px-4 sm:px-6 py-16 sm:py-24"
        >
          <div className="max-w-3xl mx-auto text-center space-y-7">
            <div className="hero-stagger flex justify-center">
              <div className="pastel-glass rounded-3xl p-2.5 shadow-sm inline-block">
                <img
                  src="/assets/splitreality-logo.jpg"
                  alt="SplitReality official emblem"
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover bg-white"
                />
              </div>
            </div>

            <p className="hero-stagger text-xs sm:text-sm font-semibold tracking-[0.26em] uppercase text-[var(--mauve-600)]">
              A UNIVERSE OF POSSIBILITIES
            </p>

            <h1 className="hero-stagger text-5xl sm:text-6xl lg:text-7xl font-semibold leading-[1.06] text-[var(--plum-950)]">
              What if things happened differently?
            </h1>

            <p className="hero-stagger text-lg sm:text-xl text-[var(--plum-700)] max-w-xl mx-auto leading-relaxed">
              Every moment has another version. Discover yours.
            </p>

            <div className="hero-stagger flex flex-wrap items-center justify-center gap-4 pt-2">
              <Link to="/explore" className="btn-plum text-base px-8 py-3.5">
                <span>Explore a Reality</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <a href="#section-fracture" className="btn-ghost-mauve text-base px-6 py-3">
                See how it splits
              </a>
            </div>
          </div>
        </section>

        {/* SECTION 02 — THE FRACTURE */}
        <section
          id="section-fracture"
          className="py-24 sm:py-32 px-4 sm:px-6"
        >
          <div className="max-w-5xl mx-auto space-y-14">
            <div className="text-center max-w-2xl mx-auto space-y-4">
              <span className="inline-block text-xs font-semibold tracking-[0.22em] uppercase text-[var(--mauve-600)]">
                02 — The Fracture
              </span>
              <h2 className="text-4xl sm:text-5xl lg:text-6xl font-semibold">
                Every moment splits.
              </h2>
              <p className="text-base sm:text-lg text-[var(--plum-700)] leading-relaxed">
                One decision. Infinite possibilities. Every moment holds a version that never happened.
              </p>
            </div>

            {/* Single Moment -> Three Pathways Diagram */}
            <div className="pastel-glass-strong rounded-3xl p-6 sm:p-10 space-y-8">
              <div className="flex flex-col items-center">
                <div className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-[var(--pastel-cream)] border border-[var(--border-strong)] text-sm font-semibold text-[var(--plum-950)] shadow-sm">
                  <Sparkles className="w-4 h-4 text-[var(--mauve-600)]" aria-hidden="true" />
                  <span>One Single Moment</span>
                </div>

                {/* SVG Branching Lines */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 600 76"
                  className="fracture-path-line w-full max-w-2xl h-16 sm:h-20 text-[var(--mauve-500)]"
                  fill="none"
                >
                  <path
                    d="M300 4 C300 38, 100 32, 100 72"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                  />
                  <path d="M300 4 L300 72" stroke="currentColor" strokeWidth="1.75" />
                  <path
                    d="M300 4 C300 38, 500 32, 500 72"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeDasharray="4 4"
                  />
                  <circle cx="300" cy="6" r="4" fill="#4f3752" />
                  <circle cx="100" cy="70" r="4" fill="#e598a6" />
                  <circle cx="300" cy="70" r="4" fill="#6ea9b4" />
                  <circle cx="500" cy="70" r="4" fill="#76a697" />
                </svg>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {[
                  {
                    num: 'Pathway I',
                    title: 'The Quiet Breakthrough',
                    desc: 'A slight shift in courage opens a doorway you never walked through.',
                    bg: 'bg-[var(--pastel-blush)]/65',
                  },
                  {
                    num: 'Pathway II',
                    title: 'The Unforeseen Detour',
                    desc: 'What seemed like a detour reroutes your entire year toward an unexpected place.',
                    bg: 'bg-[var(--pastel-powder)]/55',
                  },
                  {
                    num: 'Pathway III',
                    title: 'The Ripple Effect',
                    desc: 'One small choice cascades into conversations, friendships, and outcomes worlds apart.',
                    bg: 'bg-[var(--pastel-mint)]/65',
                  },
                ].map((path) => (
                  <div
                    key={path.num}
                    className={`fracture-card rounded-2xl p-6 border border-[var(--border-subtle)] ${path.bg} space-y-2`}
                  >
                    <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--mauve-600)]">
                      {path.num}
                    </span>
                    <h3 className="text-2xl font-semibold text-[var(--plum-950)]">{path.title}</h3>
                    <p className="text-sm text-[var(--plum-700)] leading-relaxed">{path.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 03 — THE EXPERIENCE */}
        <section
          id="section-experience"
          className="py-24 sm:py-32 px-4 sm:px-6"
        >
          <div className="max-w-5xl mx-auto space-y-12">
            <div className="text-center max-w-2xl mx-auto space-y-4">
              <span className="inline-block text-xs font-semibold tracking-[0.22em] uppercase text-[var(--mauve-600)]">
                03 — The Experience
              </span>
              <h2 className="text-4xl sm:text-5xl lg:text-6xl font-semibold">
                Enter another possibility.
              </h2>
              <p className="text-base sm:text-lg text-[var(--plum-700)]">
                Select any generated reality to step inside its unfolding story, converse with the timeline, or branch at any turning point.
              </p>
            </div>

            <div className="experience-panel pastel-glass-strong rounded-3xl p-6 sm:p-10 space-y-8">
              <div className="rounded-2xl bg-[var(--pastel-cream)]/85 border border-[var(--border-subtle)] p-5 sm:p-6">
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--mauve-600)]">
                  Original Prompt
                </span>
                <p className="font-display text-2xl sm:text-3xl font-semibold text-[var(--plum-950)] mt-1">
                  “I proposed to my crush and got rejected.”
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 space-y-3" role="tablist" aria-label="Alternative possibilities preview">
                  {EXPERIENCE_OPTIONS.map((opt) => {
                    const isSelected = opt.id === selectedPreview;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setSelectedPreview(opt.id)}
                        className={`w-full text-left rounded-2xl p-4 border transition-all cursor-pointer ${
                          isSelected
                            ? `${opt.tint} shadow-sm ring-1 ring-[var(--plum-700)]/20`
                            : 'bg-white/60 border-[var(--border-subtle)] hover:bg-white/90'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold tracking-[0.18em] text-[var(--mauve-600)]">
                            {opt.label}
                          </span>
                          <GitBranch className="w-4 h-4 text-[var(--mauve-600)]" aria-hidden="true" />
                        </div>
                        <p className="font-display text-2xl font-semibold text-[var(--plum-950)] mt-1">
                          {opt.title}
                        </p>
                        <p className="text-xs text-[var(--plum-700)] mt-1">{opt.direction}</p>
                      </button>
                    );
                  })}
                </div>

                <div
                  role="tabpanel"
                  className="lg:col-span-7 rounded-2xl bg-white/80 border border-[var(--border-subtle)] p-6 sm:p-8 space-y-5"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--mauve-600)]">
                        {activeExperience.label} — Live Story Preview
                      </span>
                      <h3 className="text-3xl font-semibold text-[var(--plum-950)] mt-0.5">
                        {activeExperience.title}
                      </h3>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-2xl rounded-tl-sm bg-[var(--pastel-lavender)]/60 p-4 text-sm sm:text-base text-[var(--plum-900)] leading-relaxed">
                      {activeExperience.snippet}
                    </div>
                    <div className="flex justify-end">
                      <div className="rounded-2xl rounded-tr-sm bg-[var(--plum-900)] text-[#fff9f5] px-4 py-2.5 text-sm max-w-xs">
                        What happens when we talk after that moment?
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      className="btn-ghost-mauve text-sm"
                      onClick={() =>
                        navigate(
                          `/explore?prompt=${encodeURIComponent(
                            'I proposed to my crush and got rejected — what if things went differently?'
                          )}`
                        )
                      }
                    >
                      <span>Try this scenario in SplitReality</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 04 — SAMPLE REALITIES */}
        <section
          id="section-samples"
          className="py-24 sm:py-32 px-4 sm:px-6"
        >
          <div className="max-w-5xl mx-auto space-y-12">
            <div className="text-center max-w-2xl mx-auto space-y-4">
              <span className="inline-block text-xs font-semibold tracking-[0.22em] uppercase text-[var(--mauve-600)]">
                04 — Sample Realities
              </span>
              <h2 className="text-4xl sm:text-5xl lg:text-6xl font-semibold">
                A different outcome. A different universe.
              </h2>
              <p className="text-base sm:text-lg text-[var(--plum-700)]">
                Choose a doorway below—or ask anything you can imagine.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.prompt}
                  type="button"
                  onClick={() =>
                    navigate(`/explore?prompt=${encodeURIComponent(sample.prompt)}`)
                  }
                  className={`sample-card ${sample.accent} group text-left pastel-glass-strong rounded-3xl p-7 flex flex-col justify-between gap-6 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-xl cursor-pointer`}
                  style={{
                    backgroundImage:
                      'linear-gradient(155deg, rgba(255,255,255,0.88) 0%, var(--card-tint) 100%)',
                  }}
                >
                  <div className="space-y-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--plum-700)]">
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      {sample.tag}
                    </span>
                    <h3 className="text-3xl font-semibold text-[var(--plum-950)] leading-snug">
                      {sample.prompt}
                    </h3>
                    <p className="text-sm text-[var(--plum-700)] leading-relaxed">
                      {sample.subtitle}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--plum-950)] group-hover:gap-3 transition-all">
                    <span>Explore this reality</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 05 — FINAL CTA */}
        <section
          id="section-final-cta"
          className="py-28 sm:py-36 px-4 sm:px-6"
        >
          <div className="cta-converge max-w-3xl mx-auto pastel-glass-strong rounded-[2rem] p-10 sm:p-14 text-center space-y-6">
            <span className="inline-block text-xs font-semibold tracking-[0.24em] uppercase text-[var(--mauve-600)]">
              ONE MOMENT. INFINITE POSSIBILITIES.
            </span>
            <h2 className="text-4xl sm:text-5xl lg:text-6xl font-semibold">
              Somewhere, another version exists.
            </h2>
            <p className="text-base sm:text-lg text-[var(--plum-700)] max-w-xl mx-auto leading-relaxed">
              Your story doesn&apos;t have to end here. Discover what could have been.
            </p>
            <div className="pt-2">
              <Link to="/explore" className="btn-plum text-base px-9 py-4">
                <span>Enter SplitReality</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
