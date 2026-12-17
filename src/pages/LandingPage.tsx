import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, GitBranch, Sparkles, Compass } from 'lucide-react';
import { DimensionalCanvas } from '@/components/DimensionalCanvas';
import { AtmosphereBackdrop } from '@/components/AtmosphereBackdrop';

gsap.registerPlugin(ScrollTrigger);

const EXPERIENCE_OPTIONS = [
  {
    id: 'leap',
    label: 'Reality 01',
    title: 'The Courageous Leap',
    tint: 'bg-[#FADADD]/42 border-[#d98c9d]/45',
    direction: 'Saying yes to an unfamiliar city reshapes what you believe you can build.',
    snippet:
      'Six months after arriving with two suitcases, a late studio conversation opens the door you once thought was out of reach.',
  },
  {
    id: 'rooted',
    label: 'Reality 02',
    title: 'The Rooted Season',
    tint: 'bg-[#BEE3DB]/44 border-[#6ea89c]/45',
    direction: 'Staying close to home turns ordinary routines into something deeply rewarding.',
    snippet:
      'Turning down the move keeps you near family and old friends—and a quiet weekend coffee sparks the partnership that defines your year.',
  },
  {
    id: 'second-door',
    label: 'Reality 03',
    title: 'The Second Door',
    tint: 'bg-[#D0DDFB]/44 border-[#7f94d8]/45',
    direction: 'Waiting through uncertainty brings a missed chance back around in a different form.',
    snippet:
      'You pause through winter, learn a new craft instead, and meet someone right where you are launching the exact project you imagined.',
  },
];

const SAMPLE_PROMPTS = [
  {
    prompt: 'What if they said yes?',
    subtitle: 'Step inside a moment where warmth and honesty began a chapter you hoped for.',
    tag: 'Love & Hope',
    accent: 'accent-blush',
  },
  {
    prompt: 'What if Ronaldo won the World Cup?',
    subtitle: 'Relive the final whistle, the stadium roar, and the ripple across football history.',
    tag: 'Joy & Legacy',
    accent: 'accent-peach',
  },
  {
    prompt: 'What if you took the other opportunity?',
    subtitle: 'Follow the unfamiliar skyline, the leap of faith, and who you became along the way.',
    tag: 'Ambition',
    accent: 'accent-periwinkle',
  },
];

export function LandingPage() {
  const pageRef = useRef<HTMLDivElement>(null);
  const heroBgParallaxRef = useRef<HTMLDivElement>(null);
  const scrollProgressRef = useRef(0);
  const [selectedPreview, setSelectedPreview] = useState(EXPERIENCE_OPTIONS[0].id);
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'SplitReality — One Moment, Infinite Realities';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const ctx = gsap.context(() => {
      // Track global scroll progress for the Three.js scene & subtle GPU background parallax
      ScrollTrigger.create({
        trigger: pageRef.current,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
        onUpdate: (self) => {
          scrollProgressRef.current = self.progress;
          if (!reduced && heroBgParallaxRef.current) {
            const parallaxY = Math.min(84, self.progress * 180);
            heroBgParallaxRef.current.style.transform = `translate3d(0, ${parallaxY.toFixed(1)}px, 0) scale(1.06)`;
          }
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
    <div ref={pageRef} className="relative theme-editorial">
      {/* Sunrise & mountain backdrop behind the 3D hourglass in Hero with subtle scroll parallax */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[calc(100dvh-4.5rem)] z-0 overflow-hidden">
        <div
          ref={heroBgParallaxRef}
          className="w-full h-full will-change-transform"
          style={{ transform: 'translate3d(0, 0, 0) scale(1.06)' }}
        >
          <AtmosphereBackdrop variant="hero" className="w-full h-full" />
        </div>
      </div>

      <DimensionalCanvas scrollProgressRef={scrollProgressRef} />

      <div className="relative z-10">
        {/* SECTION 01 — HERO */}
        <section
          id="section-hero"
          className="relative overflow-hidden min-h-[calc(100dvh-4.5rem)] flex items-center justify-center px-4 sm:px-6 pt-20 pb-14 sm:pt-24 sm:pb-16"
        >
          <div className="relative z-10 max-w-3xl mx-auto text-center space-y-5 sm:space-y-6">
            <p className="hero-stagger text-sm sm:text-[15px] font-medium tracking-[0.015em] text-[#352238]/90">
              One moment, infinite realities.
            </p>

            <h1 className="hero-stagger text-[2.65rem] sm:text-6xl lg:text-[4.35rem] font-medium leading-[1.08] text-[#352238]">
              What if things
              <br className="hidden sm:block" /> happened{' '}
              <em className="italic font-normal">differently?</em>
            </h1>

            <p className="hero-stagger text-base sm:text-[1.15rem] font-medium text-[#352238]/90 max-w-xl mx-auto leading-[1.55]">
              Think of a moment you still wonder about.
              <br className="hidden sm:inline" /> Explore where a different choice might have led.
            </p>

            <div className="hero-stagger flex flex-wrap items-center justify-center gap-3.5 sm:gap-4 pt-3">
              <Link
                to="/explore"
                className="btn-plum text-sm sm:text-base px-7 sm:px-8 py-3.5 shadow-[0_12px_30px_-12px_rgba(53,34,56,0.45)]"
              >
                <span>Explore a Reality</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <a
                href="#section-fracture"
                className="btn-ghost-mauve !bg-[#FAF7F2]/94 hover:!bg-white !border-[#FAF7F2] !text-[#352238] shadow-[0_10px_24px_-12px_rgba(53,34,56,0.22)] text-sm sm:text-base px-7 py-3.5"
              >
                How it works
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
              <span className="inline-block text-xs sm:text-sm font-medium tracking-[0.04em] text-[var(--mauve-600)]">
                02 — How it works
              </span>
              <h2 className="text-4xl sm:text-5xl font-medium">
                Every moment holds another path.
              </h2>
              <p className="text-base sm:text-lg text-[var(--plum-700)] leading-relaxed">
                One decision carries more than one outcome. Step back to a crossroads and see where ambition, curiosity, connection, or luck could take you.
              </p>
            </div>

            {/* Single Moment -> Three Pathways Diagram */}
            <div className="rounded-3xl p-6 sm:p-10 space-y-8 bg-[#FAF7F2]/92 border border-[var(--border-subtle)] shadow-[0_20px_50px_-24px_rgba(53,34,56,0.14)]">
              <div className="flex flex-col items-center">
                <div className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-[#FAF7F2] border border-[var(--border-strong)] text-sm font-medium text-[var(--plum-950)] shadow-xs">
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
                    strokeWidth="1.6"
                    strokeDasharray="4 4"
                  />
                  <path d="M300 4 L300 72" stroke="currentColor" strokeWidth="1.6" />
                  <path
                    d="M300 4 C300 38, 500 32, 500 72"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeDasharray="4 4"
                  />
                  <circle cx="300" cy="6" r="4" fill="#352238" />
                  <circle cx="100" cy="70" r="4" fill="#d98c9d" />
                  <circle cx="300" cy="70" r="4" fill="#dda070" />
                  <circle cx="500" cy="70" r="4" fill="#6ea89c" />
                </svg>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {[
                  {
                    num: 'Pathway I',
                    title: 'The Courageous Turn',
                    desc: 'You speak up, apply, or take the chance you almost talked yourself out of.',
                    accentBorder: 'border-t-2 border-t-[#D89DA9]',
                    tintBg: 'bg-gradient-to-br from-[#FADADD]/28 via-[#FAF7F2]/96 to-[#FAF7F2]/94',
                  },
                  {
                    num: 'Pathway II',
                    title: 'The Unplanned Detour',
                    desc: 'What felt like uncertainty quietly leads toward new people, fresh work, and a different pace.',
                    accentBorder: 'border-t-2 border-t-[#E6B18C]',
                    tintBg: 'bg-gradient-to-br from-[#FDE4CF]/32 via-[#FAF7F2]/96 to-[#FAF7F2]/94',
                  },
                  {
                    num: 'Pathway III',
                    title: 'The Shared Joy',
                    desc: 'One honest afternoon changes a friendship, a family tradition, or a future you share.',
                    accentBorder: 'border-t-2 border-t-[#91B8AA]',
                    tintBg: 'bg-gradient-to-br from-[#BEE3DB]/30 via-[#FAF7F2]/96 to-[#FAF7F2]/94',
                  },
                ].map((path) => (
                  <div
                    key={path.num}
                    className={`fracture-card rounded-2xl p-6 border border-[var(--border-subtle)] ${path.accentBorder} ${path.tintBg} shadow-[0_12px_30px_-20px_rgba(53,34,56,0.12)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-18px_rgba(53,34,56,0.16)] space-y-2`}
                  >
                    <span className="text-xs font-medium tracking-[0.04em] text-[var(--mauve-600)]">
                      {path.num}
                    </span>
                    <h3 className="text-2xl font-medium text-[var(--plum-950)]">{path.title}</h3>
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
              <span className="inline-block text-xs sm:text-sm font-medium tracking-[0.04em] text-[var(--mauve-600)]">
                03 — The Experience
              </span>
              <h2 className="text-4xl sm:text-5xl font-medium">
                Step inside another outcome.
              </h2>
              <p className="text-base sm:text-lg text-[var(--plum-700)] leading-relaxed">
                Stand at the crossroads, choose a direction, and see how your story unfolds—then ask follow-up questions or branch again at any point.
              </p>
            </div>

            <div className="experience-panel rounded-3xl p-6 sm:p-10 space-y-8 bg-[#FAF7F2]/94 border border-[var(--border-subtle)] shadow-[0_20px_50px_-24px_rgba(53,34,56,0.14)]">
              <div className="rounded-2xl bg-gradient-to-r from-[#FDE4CF]/30 via-[#FAF7F2] to-[#DCE6F0]/28 border border-[var(--border-subtle)] p-5 sm:p-6">
                <span className="text-xs font-medium tracking-[0.04em] text-[var(--mauve-600)]">
                  Example moment
                </span>
                <p className="font-display text-2xl sm:text-3xl font-medium text-[var(--plum-950)] mt-1">
                  “I had the chance to move across the country for my dream work.”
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
                        className={`w-full text-left rounded-2xl p-4 border transition-all duration-300 cursor-pointer ${
                          isSelected
                            ? `${opt.tint} shadow-[0_12px_28px_-18px_rgba(53,34,56,0.2)] ring-1 ring-[var(--plum-900)]/12`
                            : 'bg-[#FAF7F2]/90 border-[var(--border-subtle)] hover:bg-white hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium tracking-[0.03em] text-[var(--mauve-600)]">
                            {opt.label}
                          </span>
                          <GitBranch className="w-4 h-4 text-[var(--mauve-600)]" aria-hidden="true" />
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-medium text-[var(--plum-950)] mt-1">
                          {opt.title}
                        </p>
                        <p className="text-sm text-[var(--plum-700)] mt-1 leading-relaxed">{opt.direction}</p>
                      </button>
                    );
                  })}
                </div>

                <div
                  role="tabpanel"
                  className="lg:col-span-7 rounded-2xl bg-[#FAF7F2] border border-[var(--border-subtle)] shadow-[0_12px_30px_-20px_rgba(53,34,56,0.1)] p-6 sm:p-8 space-y-5"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                    <div>
                      <span className="text-xs font-medium tracking-[0.03em] text-[var(--mauve-600)]">
                        {activeExperience.label} — Story preview
                      </span>
                      <h3 className="text-2xl sm:text-3xl font-medium text-[var(--plum-950)] mt-0.5">
                        {activeExperience.title}
                      </h3>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-2xl rounded-tl-sm bg-[#DCE6F0]/45 border border-[var(--border-subtle)] p-4 text-sm sm:text-base text-[var(--plum-900)] leading-relaxed">
                      {activeExperience.snippet}
                    </div>
                    <div className="flex justify-end">
                      <div className="rounded-2xl rounded-tr-sm bg-[var(--plum-900)] text-[#fff9f5] px-4 py-2.5 text-sm max-w-xs">
                        How does life feel a year after choosing this path?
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
                            'I had the chance to move across the country for my dream work — what if things went differently?'
                          )}`
                        )
                      }
                    >
                      <span>Try this scenario</span>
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
              <span className="inline-block text-xs sm:text-sm font-medium tracking-[0.04em] text-[var(--mauve-600)]">
                04 — Sample Realities
              </span>
              <h2 className="text-4xl sm:text-5xl font-medium">
                Start from a familiar question.
              </h2>
              <p className="text-base sm:text-lg text-[var(--plum-700)] leading-relaxed">
                Pick a starting point below, or bring your own question about love, pride, uncertainty, or hope.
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
                  className={`sample-card ${sample.accent} group text-left rounded-3xl p-7 flex flex-col justify-between gap-6 bg-[#FAF7F2]/94 border border-[var(--border-subtle)] shadow-[0_14px_34px_-22px_rgba(53,34,56,0.14)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_22px_48px_-22px_rgba(53,34,56,0.18)] cursor-pointer`}
                  style={{
                    backgroundImage:
                      'linear-gradient(160deg, rgba(250,247,242,0.96) 0%, rgba(250,247,242,0.88) 62%, var(--card-tint) 100%)',
                  }}
                >
                  <div className="space-y-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF7F2] border border-[var(--border-subtle)] text-xs font-medium tracking-[0.02em] text-[var(--plum-700)]">
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      {sample.tag}
                    </span>
                    <h3 className="text-2xl sm:text-[1.75rem] font-medium text-[var(--plum-950)] leading-snug">
                      {sample.prompt}
                    </h3>
                    <p className="text-sm text-[var(--plum-700)] leading-relaxed">
                      {sample.subtitle}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--plum-950)] group-hover:gap-3 transition-all">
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
          <div className="cta-converge max-w-3xl mx-auto rounded-[2rem] p-10 sm:p-14 text-center space-y-6 bg-[#FAF7F2]/94 border border-[var(--border-subtle)] shadow-[0_22px_54px_-24px_rgba(53,34,56,0.16)]">
            <span className="inline-block text-xs sm:text-sm font-medium tracking-[0.03em] text-[var(--mauve-600)]">
              One moment, infinite realities.
            </span>
            <h2 className="text-4xl sm:text-5xl font-medium">
              Somewhere, another version{' '}
              <em className="italic font-normal">exists.</em>
            </h2>
            <p className="text-base sm:text-lg text-[var(--plum-700)] max-w-xl mx-auto leading-relaxed">
              Bring a memory you treasure, a quiet curiosity, an ambition you hesitated on, or an unanswered what-if—and see where it leads.
            </p>
            <div className="pt-2">
              <Link to="/explore" className="btn-plum text-base px-9 py-4">
                <span>Explore a Reality</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
