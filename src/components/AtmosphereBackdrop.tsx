interface AtmosphereBackdropProps {
  variant?: 'hero' | 'explore' | 'crossroads-loading';
  className?: string;
}

/**
 * Lightweight, CSS/SVG atmospheric sunrise & distant misty mountain backdrop
 * matching the Crossroads palette with zero WebGL/Three.js overhead.
 */
export function AtmosphereBackdrop({
  variant = 'hero',
  className = '',
}: AtmosphereBackdropProps) {
  const isExplore = variant === 'explore';
  const isLoading = variant === 'crossroads-loading';

  if (variant === 'hero') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none overflow-hidden select-none ${className}`}
      >
        {/* Lightweight optimized panoramic sunrise, misty mountains, and sunlit green hills from Crossroads */}
        <img
          src="/assets/environment/splitreality-sunrise-hero.jpg"
          alt=""
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 w-full h-full object-cover object-[16%_55%]"
        />

        {/* Warm morning sunrise bloom anchored at left horizon */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 9% 60%, rgba(255, 249, 224, 0.44) 0%, rgba(253, 228, 207, 0.2) 18%, transparent 42%), radial-gradient(ellipse 80% 42% at 50% 0%, rgba(220, 230, 240, 0.16) 0%, transparent 70%)',
          }}
        />

        {/* Extremely slow, lightweight GPU-composited peach/ivory cloud drift across upper sky */}
        <div
          className="sr-cloud-drift absolute inset-x-[-10%] top-[6%] h-[34%] opacity-55"
          style={{
            background:
              'radial-gradient(ellipse 36% 42% at 28% 48%, rgba(253, 228, 207, 0.42) 0%, transparent 72%), radial-gradient(ellipse 42% 48% at 68% 36%, rgba(250, 247, 242, 0.34) 0%, transparent 74%), radial-gradient(ellipse 30% 40% at 84% 58%, rgba(250, 218, 221, 0.28) 0%, transparent 72%)',
          }}
        />

        {/* Gentle ambient mist hovering lazily across mid mountain valleys */}
        <div
          className="sr-mist-drift absolute inset-x-[-8%] top-[44%] h-[28%] opacity-48"
          style={{
            background:
              'radial-gradient(ellipse 48% 55% at 32% 52%, rgba(220, 230, 240, 0.46) 0%, transparent 76%), radial-gradient(ellipse 45% 50% at 72% 48%, rgba(250, 247, 242, 0.44) 0%, transparent 76%)',
          }}
        />

        {/* Localized soft warm ivory gradient strictly behind central Hero text & hourglass for contrast */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 52% 40% at 50% 47%, rgba(250, 247, 242, 0.2) 0%, rgba(250, 247, 242, 0.1) 56%, rgba(250, 247, 242, 0) 100%)',
          }}
        />

        {/* Subtle bottom feather only at the lower boundary so Hero hills meet Section 02 ivory smoothly */}
        <div
          className="absolute inset-x-0 bottom-0 h-20"
          style={{
            background:
              'linear-gradient(180deg, rgba(250, 247, 242, 0) 0%, rgba(250, 247, 242, 0.92) 100%)',
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none overflow-hidden select-none ${className}`}
    >
      {/* Upper-left warm morning sunrise wash & misty sky veil */}
      <div
        className="absolute inset-0"
        style={{
          background: isExplore
            ? 'radial-gradient(ellipse 68% 54% at 14% 14%, rgba(253, 228, 207, 0.72) 0%, rgba(250, 218, 221, 0.24) 44%, transparent 74%), radial-gradient(ellipse 75% 58% at 86% 18%, rgba(208, 221, 251, 0.45) 0%, rgba(220, 230, 240, 0.22) 52%, transparent 80%), linear-gradient(180deg, rgba(250, 247, 242, 0.42) 0%, rgba(220, 230, 240, 0.26) 46%, rgba(250, 247, 242, 0.94) 100%)'
            : isLoading
              ? 'radial-gradient(ellipse 62% 52% at 16% 18%, rgba(253, 228, 207, 0.78) 0%, rgba(250, 218, 221, 0.26) 46%, transparent 76%), radial-gradient(ellipse 70% 54% at 84% 20%, rgba(220, 230, 240, 0.65) 0%, transparent 74%), linear-gradient(180deg, #DCE6F0 0%, #FAF7F2 56%, #EEF1E7 100%)'
              : 'radial-gradient(ellipse 58% 48% at 14% 16%, rgba(253, 228, 207, 0.62) 0%, rgba(250, 218, 221, 0.2) 45%, transparent 74%), radial-gradient(ellipse 62% 52% at 86% 24%, rgba(220, 230, 240, 0.46) 0%, rgba(208, 221, 251, 0.2) 50%, transparent 78%)',
        }}
      />

      {/* Soft sun halo in upper left */}
      <div
        className="absolute -top-16 -left-16 w-[22rem] h-[22rem] sm:w-[28rem] sm:h-[28rem] rounded-full opacity-70"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 249, 235, 0.9) 0%, rgba(253, 228, 207, 0.5) 36%, transparent 72%)',
        }}
      />

      {/* Very softly faded layered distant mountain ridges anchored toward the lower horizon */}
      <svg
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        className={`absolute inset-x-0 bottom-0 w-full ${
          isLoading
            ? 'h-[54%] opacity-85'
            : isExplore
              ? 'h-[48%] sm:h-[52%] opacity-75'
              : 'h-[42%] sm:h-[46%] opacity-55'
        }`}
      >
        <defs>
          <linearGradient id={`sr-ridge-far-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D0DDFB" stopOpacity="0.48" />
            <stop offset="65%" stopColor="#DCE6F0" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FAF7F2" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`sr-ridge-mid-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#DCE6F0" stopOpacity="0.58" />
            <stop offset="72%" stopColor="#B5BF98" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#FAF7F2" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`sr-hill-fore-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B5BF98" stopOpacity={isLoading ? '0.32' : '0.16'} />
            <stop offset="72%" stopColor="#FAF7F2" stopOpacity={isLoading ? '0.88' : '0.68'} />
            <stop offset="100%" stopColor="#FAF7F2" stopOpacity={isLoading || isExplore ? '1' : '0'} />
          </linearGradient>
        </defs>

        {/* Distant periwinkle/misty mountain silhouette */}
        <path
          d="M0 245 Q 160 158 340 198 T 690 164 T 1055 192 T 1440 148 L 1440 420 L 0 420 Z"
          fill={`url(#sr-ridge-far-${variant})`}
        />
        {/* Mid mountain mist layer */}
        <path
          d="M0 282 Q 210 210 430 246 T 870 222 T 1260 250 T 1440 226 L 1440 420 L 0 420 Z"
          fill={`url(#sr-ridge-mid-${variant})`}
        />
        {/* Gentle rolling meadow mist whisper dissolving into warm ivory */}
        <path
          d="M0 326 Q 320 278 680 318 T 1440 296 L 1440 420 L 0 420 Z"
          fill={`url(#sr-hill-fore-${variant})`}
        />
      </svg>

      {/* Bottom warm ivory fade feather ensuring seamless integration with page content */}
      <div
        className="absolute inset-x-0 bottom-0 h-28"
        style={{
          background:
            isLoading || isExplore
              ? 'linear-gradient(180deg, rgba(250, 247, 242, 0) 0%, rgba(250, 247, 242, 0.85) 100%)'
              : 'linear-gradient(180deg, rgba(250, 247, 242, 0) 0%, rgba(250, 247, 242, 0.45) 100%)',
        }}
      />
    </div>
  );
}
