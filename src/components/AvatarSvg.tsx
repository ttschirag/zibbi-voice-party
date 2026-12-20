'use client';

import { getAvatarPreset } from '@/lib/avatars';

interface AvatarSvgProps {
  avatarId: string;
  size?: number;
  className?: string;
  fluid?: boolean;
}

export function AvatarSvg({ avatarId, size = 48, className, fluid = false }: AvatarSvgProps) {
  const preset = getAvatarPreset(avatarId);
  const gradId = `av-${preset.id}`;

  return (
    <svg
      width={fluid ? '100%' : size}
      height={fluid ? '100%' : size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={preset.label}
      style={{ display: 'block', borderRadius: '50%' }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={preset.bgFrom} />
          <stop offset="100%" stopColor={preset.bgTo} />
        </linearGradient>
      </defs>
      <rect width="80" height="80" rx="40" fill={`url(#${gradId})`} />
      <circle cx="40" cy="36" r="28" fill="rgba(255,255,255,0.08)" />

      {/* Shoulders */}
      <path d="M16 74C18 58 28 53 40 53C52 53 62 58 64 74V80H16V74Z" fill="#17112f" />
      <path d="M29 54C33 60 47 60 51 54" stroke={preset.accent} strokeWidth="2.5" strokeLinecap="round" />

      {/* Neck */}
      <rect x="34" y="45" width="12" height="11" rx="5" fill={preset.skin} />

      {/* Back Hair */}
      <path d="M20 35C20 20 29 14 40 14C51 14 60 20 60 35V46C55 48 25 48 20 46V35Z" fill={preset.hair} />

      {/* Head */}
      <ellipse cx="40" cy="35" rx="15.5" ry="17" fill={preset.skin} />

      {/* Front Hair */}
      <path d="M24 31C24 20 31 16 40 16C49 16 56 21 56 30C51 24 44 23 39 26C33 23 27 25 24 31Z" fill={preset.hair} />

      {/* Eyes */}
      <circle cx="34.5" cy="35.5" r="2.2" fill="#1e1b4b" />
      <circle cx="45.5" cy="35.5" r="2.2" fill="#1e1b4b" />
      <circle cx="35.2" cy="34.7" r="0.8" fill="#ffffff" />
      <circle cx="46.2" cy="34.7" r="0.8" fill="#ffffff" />

      {/* Blush */}
      <ellipse cx="30" cy="40" rx="2.8" ry="1.4" fill="rgba(244,114,182,0.45)" />
      <ellipse cx="50" cy="40" rx="2.8" ry="1.4" fill="rgba(244,114,182,0.45)" />

      {/* Smile */}
      <path d="M35.5 42.5C37.5 45 42.5 45 44.5 42.5" stroke="#7c2d12" strokeWidth="2" strokeLinecap="round" />

      {/* Accessories */}
      {preset.accessory === 'headphones' && (
        <g>
          <path d="M20 36C20 22 29 13 40 13C51 13 60 22 60 36" stroke={preset.accent} strokeWidth="3.5" fill="none" />
          <rect x="17" y="31" width="7" height="14" rx="3.5" fill={preset.accent} />
          <rect x="56" y="31" width="7" height="14" rx="3.5" fill={preset.accent} />
        </g>
      )}
      {preset.accessory === 'crown' && (
        <path d="M29 19L32 9L40 15L48 9L51 19H29Z" fill={preset.accent} stroke="#92400e" strokeWidth="1.2" strokeLinejoin="round" />
      )}
      {preset.accessory === 'glasses' && (
        <g>
          <rect x="28" y="31.5" width="10.5" height="7.5" rx="2.5" stroke={preset.accent} strokeWidth="2" fill="rgba(255,255,255,0.12)" />
          <rect x="41.5" y="31.5" width="10.5" height="7.5" rx="2.5" stroke={preset.accent} strokeWidth="2" fill="rgba(255,255,255,0.12)" />
          <line x1="38.5" y1="35" x2="41.5" y2="35" stroke={preset.accent} strokeWidth="2" />
        </g>
      )}
      {preset.accessory === 'visor' && (
        <rect x="26.5" y="31.5" width="27" height="7" rx="3.5" fill="rgba(34,211,238,0.65)" stroke={preset.accent} strokeWidth="1.6" />
      )}
      {preset.accessory === 'mic' && (
        <g>
          <path d="M56 38C56 45 49 46 43 45" stroke={preset.accent} strokeWidth="2" strokeLinecap="round" fill="none" />
          <circle cx="42" cy="45" r="2.6" fill={preset.accent} />
        </g>
      )}
      {preset.accessory === 'cap' && (
        <path d="M23 26C25 16 32 13 41 13C50 13 56 17 57 25L63 26L23 26Z" fill={preset.accent} />
      )}
      {preset.accessory === 'halo' && (
        <ellipse cx="40" cy="11" rx="14" ry="3.6" stroke={preset.accent} strokeWidth="2.8" fill="none" />
      )}
      {preset.accessory === 'bow' && (
        <g transform="translate(50 18)">
          <circle cx="0" cy="0" r="3" fill={preset.accent} />
          <path d="M-1 -1L-8 -5L-8 5Z" fill={preset.accent} />
          <path d="M1 -1L8 -5L8 5Z" fill={preset.accent} />
        </g>
      )}
      {preset.accessory === 'star' && (
        <path d="M55 15L56.8 19.5L61.5 20L58 23.2L59 28L55 25.5L51 28L52 23.2L48.5 20L53.2 19.5Z" fill={preset.accent} />
      )}
      {preset.accessory === 'earring' && (
        <g>
          <circle cx="24" cy="42" r="2.6" fill={preset.accent} />
          <circle cx="56" cy="42" r="2.6" fill={preset.accent} />
        </g>
      )}
      {preset.accessory === 'spark' && (
        <path d="M22 18L24 12L26 18L32 20L26 22L24 28L22 22L16 20Z" fill={preset.accent} />
      )}
      {preset.accessory === 'mask' && (
        <path d="M26 39H54C54 47 48 51 40 51C32 51 26 47 26 39Z" fill="rgba(15,23,42,0.88)" stroke={preset.accent} strokeWidth="1.6" />
      )}
    </svg>
  );
}
