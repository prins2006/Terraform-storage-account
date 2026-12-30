import { useEffect, useState } from 'react';
import type { AccentTheme } from '../types';

interface Palette {
  bg1: string;
  bg2: string;
  primary: string;
  secondary: string;
  line: string;
  motif: 'sun' | 'arc' | 'horizon' | 'monolith' | 'waves' | 'eclipse';
}

const PALETTES: Record<AccentTheme, Palette> = {
  vermilion: {
    bg1: '#231316',
    bg2: '#111015',
    primary: '#e04f3e',
    secondary: '#f0b27a',
    line: 'rgba(244, 239, 230, 0.16)',
    motif: 'sun',
  },
  indigo: {
    bg1: '#12192d',
    bg2: '#0c0f18',
    primary: '#5f76b8',
    secondary: '#b8c8f5',
    line: 'rgba(184, 200, 245, 0.16)',
    motif: 'arc',
  },
  gold: {
    bg1: '#241c11',
    bg2: '#101015',
    primary: '#d9a452',
    secondary: '#f6dfb2',
    line: 'rgba(246, 223, 178, 0.16)',
    motif: 'horizon',
  },
  sage: {
    bg1: '#12211d',
    bg2: '#0d1114',
    primary: '#689f86',
    secondary: '#b8e0cd',
    line: 'rgba(184, 224, 205, 0.16)',
    motif: 'monolith',
  },
  slate: {
    bg1: '#161f28',
    bg2: '#0d1015',
    primary: '#70879e',
    secondary: '#c5d6e6',
    line: 'rgba(197, 214, 230, 0.16)',
    motif: 'waves',
  },
  plum: {
    bg1: '#221524',
    bg2: '#0e0f16',
    primary: '#9c6b98',
    secondary: '#e3c0df',
    line: 'rgba(227, 192, 223, 0.16)',
    motif: 'eclipse',
  },
};

interface PosterArtProps {
  title: string;
  japaneseTitle?: string | null;
  year: number;
  episodes: number;
  theme: AccentTheme;
  coverUrl?: string | null;
  compact?: boolean;
  hideStamps?: boolean;
}

export function PosterArt({
  title,
  japaneseTitle,
  year,
  episodes,
  theme,
  coverUrl,
  compact = false,
  hideStamps = false,
}: PosterArtProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [coverUrl]);

  const palette = PALETTES[theme] ?? PALETTES.vermilion;
  const gradId = `pg-${theme}-${year}-${episodes}`;

  return (
    <div className={`poster-frame${compact ? ' compact' : ''}`}>
      {coverUrl && !imageFailed ? (
        <img
          src={coverUrl}
          alt={title}
          className="poster-img"
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <svg
          className="poster-svg"
          viewBox="0 0 300 400"
          preserveAspectRatio="xMidYMid slice"
          role="img"
          aria-label={`${title} editorial poster`}
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={palette.bg1} />
              <stop offset="100%" stopColor={palette.bg2} />
            </linearGradient>
          </defs>

          <rect width="300" height="400" fill={`url(#${gradId})`} />

          <g opacity="0.18" stroke={palette.line} strokeWidth="1" fill="none">
            <line x1="24" y1="0" x2="24" y2="400" />
            <line x1="276" y1="0" x2="276" y2="400" />
            <line x1="0" y1="300" x2="300" y2="300" />
          </g>

          {palette.motif === 'sun' && (
            <g>
              <circle cx="150" cy="175" r="76" fill={palette.primary} opacity="0.9" />
              <circle cx="150" cy="175" r="102" fill="none" stroke={palette.secondary} strokeOpacity="0.28" />
              <path d="M0 245 Q90 218 150 245 T300 240 L300 400 L0 400 Z" fill={palette.bg2} opacity="0.88" />
            </g>
          )}

          {palette.motif === 'arc' && (
            <g fill="none">
              <circle cx="150" cy="180" r="95" stroke={palette.primary} strokeWidth="26" opacity="0.72" />
              <circle cx="150" cy="180" r="54" stroke={palette.secondary} strokeWidth="1.5" opacity="0.55" />
              <line x1="55" y1="275" x2="245" y2="85" stroke={palette.secondary} strokeOpacity="0.35" />
            </g>
          )}

          {palette.motif === 'horizon' && (
            <g>
              <rect x="0" y="198" width="300" height="2" fill={palette.secondary} opacity="0.65" />
              <path d="M84 198 A66 66 0 0 1 216 198 Z" fill={palette.primary} opacity="0.92" />
              <path d="M108 214 H192 M96 226 H204 M118 238 H182" stroke={palette.primary} strokeWidth="3" opacity="0.45" />
            </g>
          )}

          {palette.motif === 'monolith' && (
            <g>
              <rect x="112" y="90" width="76" height="190" rx="38" fill={palette.primary} opacity="0.85" />
              <circle cx="150" cy="145" r="18" fill={palette.secondary} opacity="0.88" />
              <line x1="150" y1="163" x2="150" y2="280" stroke={palette.bg2} strokeWidth="2" opacity="0.6" />
            </g>
          )}

          {palette.motif === 'waves' && (
            <g fill="none" strokeWidth="2">
              <path d="M-20 170 Q75 110 150 170 T320 170" stroke={palette.primary} opacity="0.9" />
              <path d="M-20 198 Q75 138 150 198 T320 198" stroke={palette.secondary} opacity="0.5" />
              <path d="M-20 226 Q75 166 150 226 T320 226" stroke={palette.primary} opacity="0.35" />
              <circle cx="210" cy="112" r="24" fill={palette.secondary} opacity="0.72" />
            </g>
          )}

          {palette.motif === 'eclipse' && (
            <g>
              <circle cx="150" cy="176" r="78" fill={palette.secondary} opacity="0.78" />
              <circle cx="174" cy="166" r="70" fill={palette.bg1} />
              <circle cx="150" cy="176" r="108" fill="none" stroke={palette.primary} strokeOpacity="0.4" strokeDasharray="4 8" />
            </g>
          )}
        </svg>
      )}

      {!hideStamps && (
        <div className="poster-overlay-top">
          <span className="poster-stamp">{year}</span>
          <span className="poster-stamp">{episodes} EP</span>
        </div>
      )}

      {!coverUrl || imageFailed ? (
        <div className="poster-overlay-bottom">
          {japaneseTitle && <p className="poster-jp">{japaneseTitle}</p>}
          <p className="poster-title-hint">{title}</p>
        </div>
      ) : null}
    </div>
  );
}
