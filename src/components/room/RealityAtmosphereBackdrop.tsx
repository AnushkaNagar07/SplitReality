import { useEffect, useState } from 'react';
import type { RoomAtmosphereSpec } from '@/components/crossroads/palette';

interface RealityAtmosphereBackdropProps {
  atmosphere: RoomAtmosphereSpec;
  mode: 'immersive' | 'conversation';
  fadeFromTransition?: boolean;
}

/**
 * Lightweight CSS + optimized panorama landscape backdrop for Conversation Room.
 * Produces the four crossroads-aligned atmospheres (Dusty rose sunrise, Warm peach
 * sunset, Misty sage-green valley, Lavender twilight) without extra WebGL overhead.
 */
export function RealityAtmosphereBackdrop({
  atmosphere,
  mode,
  fadeFromTransition = false,
}: RealityAtmosphereBackdropProps) {
  const [veilVisible, setVeilVisible] = useState(fadeFromTransition);
  const isImmersive = mode === 'immersive';

  useEffect(() => {
    if (!fadeFromTransition) return;
    const timer = window.setTimeout(() => setVeilVisible(false), 60);
    return () => window.clearTimeout(timer);
  }, [fadeFromTransition]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
      style={{ backgroundColor: atmosphere.fallbackHex }}
    >
      {/* Optimized crossroads sunset panorama graded per path */}
      <img
        src="/assets/environment/splitreality-sunrise-hero.jpg"
        alt=""
        decoding="async"
        fetchPriority="high"
        className="absolute inset-0 w-full h-full object-cover scale-[1.03] transition-[filter,object-position] duration-700"
        style={{
          objectPosition: atmosphere.objectPosition,
          filter: atmosphere.imageFilter,
        }}
      />

      {/* Reality-specific atmospheric sky wash & horizon glow */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{ background: atmosphere.skyWash }}
      />
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{ background: atmosphere.horizonGlow }}
      />

      {/* Subtle GPU-composited upper cloud & mid-valley mist drift */}
      <div
        className="sr-cloud-drift absolute inset-x-[-10%] top-[5%] h-[32%] opacity-40"
        style={{
          background:
            'radial-gradient(ellipse 38% 44% at 32% 48%, rgba(250, 247, 242, 0.34) 0%, transparent 74%), radial-gradient(ellipse 40% 46% at 72% 40%, rgba(250, 247, 242, 0.28) 0%, transparent 74%)',
        }}
      />
      <div
        className="sr-mist-drift absolute inset-x-[-8%] top-[44%] h-[28%] opacity-45"
        style={{
          background:
            'radial-gradient(ellipse 48% 54% at 34% 50%, rgba(250, 247, 242, 0.38) 0%, transparent 76%), radial-gradient(ellipse 46% 48% at 72% 46%, rgba(220, 230, 240, 0.34) 0%, transparent 76%)',
        }}
      />

      {/* Localized Immersive Mode sky cushion behind top title & deep valley scrim behind floating text */}
      <div
        className={`absolute inset-x-0 top-0 h-[44%] transition-opacity duration-500 ${
          isImmersive ? 'opacity-100' : 'opacity-30'
        }`}
        style={{
          background:
            'linear-gradient(180deg, rgba(250, 247, 242, 0.56) 0%, rgba(250, 247, 242, 0.36) 44%, rgba(250, 247, 242, 0) 100%)',
        }}
      />
      <div
        className={`absolute inset-x-0 bottom-0 h-[52%] transition-opacity duration-500 ${
          isImmersive ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'linear-gradient(0deg, rgba(16, 11, 20, 0.68) 0%, rgba(16, 11, 20, 0.42) 54%, rgba(16, 11, 20, 0) 100%)',
        }}
      />

      {/* Stage 4 warm ivory entry dissolve */}
      {fadeFromTransition && (
        <div
          className={`absolute inset-0 bg-[#FAF7F2] transition-opacity duration-700 ease-out motion-reduce:transition-none ${
            veilVisible ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
}
