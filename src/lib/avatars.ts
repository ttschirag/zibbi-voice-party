export interface AvatarPreset {
  id: string;
  label: string;
  bgFrom: string;
  bgTo: string;
  ring: string;
  skin: string;
  hair: string;
  accent: string;
  accessory: 'headphones' | 'crown' | 'glasses' | 'mic' | 'star' | 'visor' | 'halo' | 'bow' | 'cap' | 'earring' | 'spark' | 'mask';
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'nova', label: 'Nova', bgFrom: '#4c1d95', bgTo: '#ec4899', ring: '#f472b6', skin: '#f6d2b8', hair: '#1e1b4b', accent: '#22d3ee', accessory: 'headphones' },
  { id: 'rex', label: 'Rex', bgFrom: '#1e3a8a', bgTo: '#06b6d4', ring: '#38bdf8', skin: '#e8b996', hair: '#0f172a', accent: '#fbbf24', accessory: 'visor' },
  { id: 'luna', label: 'Luna', bgFrom: '#312e81', bgTo: '#a855f7', ring: '#c084fc', skin: '#fbdcc4', hair: '#f472b6', accent: '#fde047', accessory: 'crown' },
  { id: 'kairo', label: 'Kairo', bgFrom: '#064e3b', bgTo: '#14b8a6', ring: '#2dd4bf', skin: '#c68d68', hair: '#18181b', accent: '#f472b6', accessory: 'glasses' },
  { id: 'aria', label: 'Aria', bgFrom: '#831843', bgTo: '#f43f5e', ring: '#fb7185', skin: '#f5ccb0', hair: '#451a03', accent: '#38bdf8', accessory: 'mic' },
  { id: 'zion', label: 'Zion', bgFrom: '#78350f', bgTo: '#f59e0b', ring: '#fbbf24', skin: '#b57b55', hair: '#111827', accent: '#22d3ee', accessory: 'cap' },
  { id: 'mira', label: 'Mira', bgFrom: '#581c87', bgTo: '#6366f1', ring: '#818cf8', skin: '#f7d6bf', hair: '#2e1065', accent: '#f9a8d4', accessory: 'halo' },
  { id: 'vex', label: 'Vex', bgFrom: '#1e293b', bgTo: '#3b82f6', ring: '#60a5fa', skin: '#dfb08c', hair: '#22d3ee', accent: '#fb7185', accessory: 'mask' },
  { id: 'zoe', label: 'Zoe', bgFrom: '#701a75', bgTo: '#db2777', ring: '#f472b6', skin: '#fce0cb', hair: '#92400e', accent: '#a78bfa', accessory: 'bow' },
  { id: 'omari', label: 'Omari', bgFrom: '#3b0764', bgTo: '#d946ef', ring: '#e879f9', skin: '#9f6845', hair: '#09090b', accent: '#fbbf24', accessory: 'star' },
  { id: 'saya', label: 'Saya', bgFrom: '#0f766e', bgTo: '#3b82f6', ring: '#34d399', skin: '#f1c6a8', hair: '#1f2937', accent: '#f472b6', accessory: 'earring' },
  { id: 'blaze', label: 'Blaze', bgFrom: '#7f1d1d', bgTo: '#f97316', ring: '#fb923c', skin: '#dca882', hair: '#450a0a', accent: '#fef08a', accessory: 'spark' },
];

export function getAvatarPreset(avatarId: string): AvatarPreset {
  return AVATAR_PRESETS.find((a) => a.id === avatarId) ?? AVATAR_PRESETS[0];
}

export function getVipFrameStyle(vipLevel: number, role: string): {
  label: string;
  border: string;
  glow: string;
  badgeBg: string;
  badgeText: string;
} {
  if (role === 'owner') {
    return {
      label: 'HOST',
      border: 'linear-gradient(135deg, #fde047, #f59e0b, #ec4899, #fde047)',
      glow: '0 0 18px rgba(251, 191, 36, 0.55)',
      badgeBg: 'linear-gradient(135deg, #f59e0b, #fbbf24)',
      badgeText: '#1c0f00',
    };
  }
  if (role === 'deputy') {
    return {
      label: 'DEPUTY',
      border: 'linear-gradient(135deg, #c084fc, #f472b6, #a855f7)',
      glow: '0 0 14px rgba(192, 132, 252, 0.5)',
      badgeBg: 'linear-gradient(135deg, #9333ea, #ec4899)',
      badgeText: '#ffffff',
    };
  }
  if (role === 'admin') {
    return {
      label: 'ADMIN',
      border: 'linear-gradient(135deg, #22d3ee, #3b82f6, #34d399)',
      glow: '0 0 14px rgba(34, 211, 238, 0.45)',
      badgeBg: 'linear-gradient(135deg, #0891b2, #2563eb)',
      badgeText: '#ffffff',
    };
  }
  if (vipLevel >= 6) {
    return {
      label: `VIP ${vipLevel}`,
      border: 'linear-gradient(135deg, #fef08a, #f59e0b, #fb7185)',
      glow: '0 0 15px rgba(251, 191, 36, 0.45)',
      badgeBg: 'linear-gradient(135deg, #b45309, #f59e0b)',
      badgeText: '#fffbeb',
    };
  }
  if (vipLevel >= 3) {
    return {
      label: `VIP ${vipLevel}`,
      border: 'linear-gradient(135deg, #a78bfa, #38bdf8, #f472b6)',
      glow: '0 0 12px rgba(167, 139, 250, 0.4)',
      badgeBg: 'linear-gradient(135deg, #6d28d9, #2563eb)',
      badgeText: '#f5f3ff',
    };
  }
  if (vipLevel >= 1) {
    return {
      label: `VIP ${vipLevel}`,
      border: 'linear-gradient(135deg, #34d399, #22d3ee)',
      glow: '0 0 10px rgba(52, 211, 153, 0.3)',
      badgeBg: 'rgba(16, 185, 129, 0.25)',
      badgeText: '#a7f3d0',
    };
  }
  return {
    label: '',
    border: 'linear-gradient(135deg, rgba(167,139,250,0.45), rgba(244,114,182,0.3))',
    glow: 'none',
    badgeBg: 'transparent',
    badgeText: '#e2e8f0',
  };
}
