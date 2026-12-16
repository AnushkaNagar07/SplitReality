import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GitBranch, Lock, MessageCircle, RefreshCw } from 'lucide-react';

export function AboutPage() {
  useEffect(() => {
    document.title = 'About — SplitReality';
  }, []);

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
      <div className="text-center space-y-4">
        <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--mauve-600)]">
          Philosophy
        </span>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold text-[var(--plum-950)]">
          One Moment. Infinite Realities.
        </h1>
        <p className="text-base sm:text-lg text-[var(--plum-700)] max-w-2xl mx-auto leading-relaxed">
          SplitReality is a conversational storytelling space built around a simple human curiosity: what might have unfolded if one moment had turned a different way?
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {[
          {
            icon: MessageCircle,
            title: 'Dialogue, Not Static Articles',
            desc: 'Each reality opens into an interactive conversation with that alternate universe. Ask questions, act, hesitate, or steer the scene turn by turn.',
            tint: 'bg-[var(--pastel-blush)]/65',
          },
          {
            icon: GitBranch,
            title: 'Non-Destructive Branching',
            desc: 'Split any moment mid-conversation into a new independent branch while keeping your original timeline intact.',
            tint: 'bg-[var(--pastel-mint)]/65',
          },
          {
            icon: RefreshCw,
            title: 'Regenerate Without Loss',
            desc: 'Generate fresh sets of realities from the same prompt or reimagine a storyline separately—previous versions stay preserved.',
            tint: 'bg-[var(--pastel-powder)]/65',
          },
          {
            icon: Lock,
            title: 'Private by Architecture',
            desc: 'Your prompts, conversations, and branches are isolated by server-verified ownership and Supabase Row Level Security.',
            tint: 'bg-[var(--pastel-periwinkle)]/65',
          },
        ].map((card) => (
          <div
            key={card.title}
            className={`pastel-glass-strong rounded-3xl p-7 space-y-3 ${card.tint}`}
          >
            <card.icon className="w-6 h-6 text-[var(--plum-900)]" aria-hidden="true" />
            <h2 className="text-2xl font-semibold text-[var(--plum-950)]">{card.title}</h2>
            <p className="text-sm text-[var(--plum-700)] leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>

      <div className="text-center pt-2">
        <Link to="/explore" className="btn-plum px-8">
          <span>Begin Your First Split</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
