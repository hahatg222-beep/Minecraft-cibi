import { useEffect, useRef, useState } from 'react';

interface IntroOverlayProps {
  onDone: () => void;
}

const SNOW_FLAKES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  left: ((i * 37 + 11) % 96) + 2,
  size: i % 4 === 0 ? 7 : i % 2 === 0 ? 5 : 4,
  dur: (3.2 + (i % 5) * 0.65).toFixed(2),
  delay: (-(i * 0.31)).toFixed(2),
  gold: i % 5 === 0,
}));

const PROGRESS_SEGMENTS = 14;

export function IntroOverlay({ onDone }: IntroOverlayProps) {
  const [phase, setPhase] = useState<'enter' | 'exit'>('enter');
  const [progress, setProgress] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const start = performance.now();
    const tick = window.setInterval(() => {
      const pct = Math.min(100, ((performance.now() - start) / 4400) * 100);
      setProgress(pct);
    }, 80);
    const tExit = window.setTimeout(() => {
      setProgress(100);
      setPhase('exit');
    }, 4400);
    const tDone = window.setTimeout(() => onDoneRef.current(), 5000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(tExit);
      window.clearTimeout(tDone);
    };
  }, []);

  const litSegments = Math.max(1, Math.round((progress / 100) * PROGRESS_SEGMENTS));

  return (
    <div
      data-testid="intro-overlay"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-end bg-[#141210] transition-opacity duration-600 select-none overflow-hidden ${
        phase === 'exit' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Full-bleed user Holiday Game Drop artwork with animated pan & zoom */}
      <img
        data-testid="intro-image"
        src="/assets/aistudio/Minecraft__Holiday_Game_Drop_2025_OV-PMP_1280x720_7ddb6c72.jpg"
        alt="Minecraft 2D Intro"
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover object-center intro-panzoom will-change-transform"
      />

      {/* Animated warm sunlight sweep across the artwork */}
      <div
        className="absolute inset-y-0 w-1/2 pointer-events-none intro-shimmer"
        style={{
          background:
            'linear-gradient(90deg, rgba(255,245,205,0) 0%, rgba(255,242,190,0.22) 50%, rgba(255,245,205,0) 100%)',
        }}
      />

      {/* Falling blocky Minecraft snow & golden sparkles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {SNOW_FLAKES.map((f) => (
          <span
            key={f.id}
            className="intro-snow absolute top-0 block pixelated"
            style={
              {
                left: `${f.left}%`,
                width: `${f.size}px`,
                height: `${f.size}px`,
                backgroundColor: f.gold ? '#ffe47a' : '#f4fbff',
                boxShadow: f.gold
                  ? '0 0 8px rgba(255, 224, 102, 0.85)'
                  : '0 0 5px rgba(215, 240, 255, 0.75)',
                '--fall-dur': `${f.dur}s`,
                '--fall-delay': `${f.delay}s`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Soft lower vignette so title & segmented progress bar stay legible */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,14,12,0.08) 0%, rgba(16,14,12,0.0) 45%, rgba(14,12,10,0.52) 76%, rgba(10,9,8,0.86) 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-2.5 px-6 pb-8 sm:pb-12 text-center">
        <div className="flex flex-col items-center gap-1.5">
          <h1
            className="font-display text-4xl sm:text-6xl font-bold tracking-wider text-[#faf4e0]"
            style={{
              textShadow:
                '0 5px 0 #1b1612, 3px 3px 0 #1b1612, -3px -3px 0 #1b1612, 3px -3px 0 #1b1612, -3px 3px 0 #1b1612, 0 10px 24px rgba(0,0,0,0.68)',
            }}
          >
            MINECRAFT 2D
          </h1>
          <p className="text-xs sm:text-sm font-semibold tracking-widest uppercase text-[#ffe070] hud-text-shadow">
            Quần xã ngẫu nhiên · Làng &amp; Dân làng · Sinh tồn
          </p>
        </div>

        {/* Minecraft-style segmented voxel loading bar */}
        <div
          className="w-60 sm:w-80 p-1 bg-[#1b1713]/90 border-2 border-[#7b7060] grid gap-1 shadow-[0_4px_14px_rgba(0,0,0,0.6)]"
          style={{ gridTemplateColumns: `repeat(${PROGRESS_SEGMENTS}, minmax(0, 1fr))` }}
          aria-label="Đang tải thế giới"
        >
          {Array.from({ length: PROGRESS_SEGMENTS }, (_, idx) => {
            const active = idx < litSegments;
            return (
              <div
                key={idx}
                className={`h-2.5 transition-colors duration-150 ${
                  active
                    ? 'bg-[#73d448] shadow-[inset_0_1px_0_#baf797]'
                    : 'bg-[#2f2923]'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
