import React, { useEffect, useId, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { Track } from '../types/music';

interface AudiobookDeckPlayerProps {
  track: Track;
  isPlaying: boolean;
  onTogglePlay: () => void;
  className?: string;
}

export const AudiobookDeckPlayer: React.FC<AudiobookDeckPlayerProps> = ({
  track,
  isPlaying,
  onTogglePlay,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const discMaskId = `cave-giant-disc-mask-${uid}`;
  const discClipId = `cave-giant-disc-clip-${uid}`;
  const fallbackGradId = `cave-giant-disc-fallback-${uid}`;
  const sheenGradId = `cave-giant-disc-sheen-${uid}`;

  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [track.id, track.artwork]);

  return (
    <div className={`relative select-none flex items-center justify-center ${className}`}>
      {/* Subtle ambient accent glow behind the spinning disc */}
      <div
        aria-hidden="true"
        className={`absolute inset-[4%] rounded-full blur-3xl transition-opacity duration-500 pointer-events-none ${
          isPlaying ? 'opacity-45' : 'opacity-15'
        }`}
        style={{
          background:
            'radial-gradient(circle at center, rgba(var(--cave-accent-rgb, 245, 158, 11), 0.35) 0%, rgba(0, 0, 0, 0) 70%)',
        }}
      />

      {/* Interactive Giant Optical CD / Disc Button */}
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
        title={isPlaying ? 'Tap disc to pause' : 'Tap disc to spin & play'}
        className="relative w-full aspect-square rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 drop-shadow-[0_30px_65px_rgba(0,0,0,0.92)] transition-transform active:scale-[0.985]"
      >
        <svg
          viewBox="0 0 600 600"
          className="w-full h-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <clipPath id={discClipId}>
              <circle cx="300" cy="300" r="294" />
            </clipPath>

            {/* Real optical CD center hole cutout */}
            <mask id={discMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="600">
              <rect x="0" y="0" width="600" height="600" fill="black" />
              <circle cx="300" cy="300" r="294" fill="white" />
              <circle cx="300" cy="300" r="24" fill="black" />
            </mask>

            <radialGradient id={fallbackGradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#27272a" />
              <stop offset="68%" stopColor="#10131a" />
              <stop offset="100%" stopColor="#07080c" />
            </radialGradient>

            <linearGradient id={sheenGradId} x1="12%" y1="8%" x2="88%" y2="92%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
              <stop offset="28%" stopColor="rgba(255,255,255,0.03)" />
              <stop offset="52%" stopColor="rgba(255,255,255,0.14)" />
              <stop offset="76%" stopColor="rgba(255,255,255,0.02)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.22)" />
            </linearGradient>
          </defs>

          <g mask={`url(#${discMaskId})`}>
            {/* Rotating Cover-Art Disc Layer */}
            <g
              className="cave-disc-spin"
              style={{
                transformOrigin: '300px 300px',
                animationPlayState: isPlaying ? 'running' : 'paused',
              }}
            >
              {!imgFailed && track.artwork ? (
                <image
                  href={track.artwork}
                  x="6"
                  y="6"
                  width="588"
                  height="588"
                  preserveAspectRatio="xMidYMid slice"
                  clipPath={`url(#${discClipId})`}
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <circle cx="300" cy="300" r="294" fill={`url(#${fallbackGradId})`} />
              )}

              {/* Subtle concentric disc micro-grooves */}
              <circle
                cx="300"
                cy="300"
                r="289"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.5"
              />
              <circle
                cx="300"
                cy="300"
                r="235"
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
                strokeDasharray="20 10"
              />
              <circle
                cx="300"
                cy="300"
                r="175"
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="1"
              />
              <circle
                cx="300"
                cy="300"
                r="112"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
            </g>

            {/* Stationary studio glass sheen & polycarbonate rim */}
            <circle cx="300" cy="300" r="294" fill={`url(#${sheenGradId})`} />

            {/* Outer beveled polycarbonate rim */}
            <circle
              cx="300"
              cy="300"
              r="292"
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="3"
            />

            {/* Clear optical CD inner clamping collar around spindle hole */}
            <circle
              cx="300"
              cy="300"
              r="46"
              fill="rgba(255,255,255,0.14)"
              stroke="rgba(255,255,255,0.34)"
              strokeWidth="2"
            />
            <circle
              cx="300"
              cy="300"
              r="34"
              fill="rgba(18,20,26,0.45)"
              stroke="rgba(255,255,255,0.42)"
              strokeWidth="1.5"
            />
            <circle
              cx="300"
              cy="300"
              r="25.5"
              fill="none"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="2"
            />
          </g>
        </svg>

        {/* Subtle center icon cue only when image fails */}
        {imgFailed && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Disc3 className="w-20 h-20 text-amber-300/30" />
          </div>
        )}
      </button>
    </div>
  );
};
