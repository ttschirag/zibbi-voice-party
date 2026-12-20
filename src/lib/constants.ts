import type { MusicTrack, SoundEffectId, ThemeId } from './types';

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  subtitle: string;
  bgGradient: string;
  stageGlow: string;
  accent: string;
  accentSecondary: string;
  swatch: string;
}

export const ROOM_THEMES: ThemeConfig[] = [
  {
    id: 'midnight',
    name: 'Midnight Violet',
    subtitle: 'Signature Zibbi lounge',
    bgGradient:
      'radial-gradient(ellipse 90% 60% at 50% -10%, rgba(139, 92, 246, 0.36), transparent 62%), radial-gradient(ellipse 70% 55% at 88% 92%, rgba(236, 72, 153, 0.2), transparent 60%), radial-gradient(ellipse 65% 50% at 10% 70%, rgba(56, 189, 248, 0.14), transparent 58%), linear-gradient(165deg, #0b071a 0%, #120b2d 46%, #070412 100%)',
    stageGlow: 'rgba(139, 92, 246, 0.35)',
    accent: '#a78bfa',
    accentSecondary: '#f472b6',
    swatch: 'linear-gradient(135deg, #6d28d9, #ec4899)',
  },
  {
    id: 'cyber',
    name: 'Cyber Tokyo',
    subtitle: 'Electric magenta & cyan',
    bgGradient:
      'radial-gradient(ellipse 85% 55% at 50% -15%, rgba(34, 211, 238, 0.3), transparent 60%), radial-gradient(ellipse 75% 55% at 90% 80%, rgba(244, 63, 94, 0.25), transparent 60%), radial-gradient(ellipse 60% 45% at 12% 35%, rgba(99, 102, 241, 0.2), transparent 60%), linear-gradient(165deg, #050a18 0%, #0d1230 50%, #05060f 100%)',
    stageGlow: 'rgba(34, 211, 238, 0.32)',
    accent: '#22d3ee',
    accentSecondary: '#fb7185',
    swatch: 'linear-gradient(135deg, #06b6d4, #f43f5e)',
  },
  {
    id: 'velvet',
    name: 'Velvet Gold',
    subtitle: 'VIP penthouse aura',
    bgGradient:
      'radial-gradient(ellipse 85% 55% at 50% -12%, rgba(245, 158, 11, 0.28), transparent 62%), radial-gradient(ellipse 70% 50% at 85% 88%, rgba(168, 85, 247, 0.22), transparent 60%), radial-gradient(ellipse 60% 45% at 12% 72%, rgba(217, 119, 6, 0.16), transparent 60%), linear-gradient(165deg, #130b14 0%, #1c1020 48%, #0a060b 100%)',
    stageGlow: 'rgba(245, 158, 11, 0.3)',
    accent: '#fbbf24',
    accentSecondary: '#c084fc',
    swatch: 'linear-gradient(135deg, #f59e0b, #7e22ce)',
  },
  {
    id: 'ocean',
    name: 'Ocean Pulse',
    subtitle: 'Deep indigo acoustics',
    bgGradient:
      'radial-gradient(ellipse 85% 60% at 50% -10%, rgba(56, 189, 248, 0.3), transparent 60%), radial-gradient(ellipse 70% 50% at 82% 85%, rgba(45, 212, 191, 0.22), transparent 60%), radial-gradient(ellipse 60% 50% at 12% 55%, rgba(79, 70, 229, 0.2), transparent 58%), linear-gradient(165deg, #050f1c 0%, #091c34 50%, #040912 100%)',
    stageGlow: 'rgba(45, 212, 191, 0.3)',
    accent: '#2dd4bf',
    accentSecondary: '#60a5fa',
    swatch: 'linear-gradient(135deg, #0ea5e9, #14b8a6)',
  },
  {
    id: 'aurora',
    name: 'Rose Aurora',
    subtitle: 'Late-night chill wave',
    bgGradient:
      'radial-gradient(ellipse 85% 55% at 50% -12%, rgba(244, 114, 182, 0.32), transparent 60%), radial-gradient(ellipse 75% 55% at 15% 88%, rgba(129, 140, 248, 0.26), transparent 60%), radial-gradient(ellipse 55% 45% at 88% 35%, rgba(251, 146, 60, 0.16), transparent 58%), linear-gradient(165deg, #16081a 0%, #200d2a 50%, #0a040f 100%)',
    stageGlow: 'rgba(244, 114, 182, 0.34)',
    accent: '#f472b6',
    accentSecondary: '#818cf8',
    swatch: 'linear-gradient(135deg, #ec4899, #6366f1)',
  },
];

export const BUILT_IN_TRACKS: MusicTrack[] = [
  {
    id: 'midnight-lofi',
    title: 'Midnight Lo-Fi Lounge',
    artist: 'Zibbi Studio Beats',
    genre: 'Lo-Fi Chill',
    bpm: 82,
    durationSec: 210,
    accentColor: '#a78bfa',
  },
  {
    id: 'neon-synthwave',
    title: 'Neon Synthwave Drive',
    artist: 'Zibbi Karaoke Lab',
    genre: 'Synthwave',
    bpm: 108,
    durationSec: 240,
    accentColor: '#22d3ee',
  },
  {
    id: 'velvet-acoustic',
    title: 'Velvet Acoustic Chill',
    artist: 'Zibbi Unplugged',
    genre: 'Acoustic Vibe',
    bpm: 74,
    durationSec: 195,
    accentColor: '#fbbf24',
  },
  {
    id: 'golden-bounce',
    title: 'Golden Hour Bounce',
    artist: 'Zibbi Party Mix',
    genre: 'Groove Instrumental',
    bpm: 118,
    durationSec: 225,
    accentColor: '#f472b6',
  },
];

export interface SoundEffectMeta {
  id: SoundEffectId;
  label: string;
  emoji: string;
  color: string;
}

export const SOUNDBOARD_EFFECTS: SoundEffectMeta[] = [
  { id: 'applause', label: 'Applause', emoji: '👏', color: '#22d3ee' },
  { id: 'laughter', label: 'Laughter', emoji: '😂', color: '#fbbf24' },
  { id: 'cheer', label: 'Cheer', emoji: '🎉', color: '#f472b6' },
  { id: 'drumroll', label: 'Drumroll', emoji: '🥁', color: '#a78bfa' },
  { id: 'airhorn', label: 'Airhorn', emoji: '📯', color: '#fb7185' },
  { id: 'crickets', label: 'Crickets', emoji: '🦗', color: '#34d399' },
];

export interface StickerItem {
  id: string;
  label: string;
  emoji: string;
  bg: string;
  anim: 'float' | 'pulse' | 'spin' | 'bounce' | 'shake' | 'pop';
}

export const PARTY_STICKERS: StickerItem[] = [
  { id: 'rocket', label: 'Hype Rocket', emoji: '🚀', bg: 'linear-gradient(135deg, #4f46e5, #ec4899)', anim: 'float' },
  { id: 'crown', label: 'VIP Crown', emoji: '👑', bg: 'linear-gradient(135deg, #d97706, #fbbf24)', anim: 'pulse' },
  { id: 'disco', label: 'Disco Vibes', emoji: '🪩', bg: 'linear-gradient(135deg, #0ea5e9, #8b5cf6)', anim: 'spin' },
  { id: 'fire', label: 'On Fire', emoji: '🔥', bg: 'linear-gradient(135deg, #dc2626, #f59e0b)', anim: 'bounce' },
  { id: 'mic', label: 'Mic Drop', emoji: '🎤', bg: 'linear-gradient(135deg, #7c3aed, #22d3ee)', anim: 'shake' },
  { id: 'party', label: 'Party Time', emoji: '🥳', bg: 'linear-gradient(135deg, #ec4899, #fbbf24)', anim: 'bounce' },
  { id: 'heart', label: 'Love Wave', emoji: '💖', bg: 'linear-gradient(135deg, #f43f5e, #c084fc)', anim: 'pulse' },
  { id: 'cheers', label: 'Cheers!', emoji: '🥂', bg: 'linear-gradient(135deg, #b45309, #fcd34d)', anim: 'shake' },
  { id: 'diamond', label: 'Diamond', emoji: '💎', bg: 'linear-gradient(135deg, #06b6d4, #6366f1)', anim: 'pop' },
  { id: 'roses', label: 'Roses', emoji: '🌹', bg: 'linear-gradient(135deg, #be123c, #fb7185)', anim: 'float' },
  { id: 'star', label: 'Superstar', emoji: '🤩', bg: 'linear-gradient(135deg, #9333ea, #f472b6)', anim: 'pop' },
  { id: 'shades', label: 'Cool Host', emoji: '😎', bg: 'linear-gradient(135deg, #1d4ed8, #2dd4bf)', anim: 'pulse' },
];

export interface GiftItem {
  id: string;
  name: string;
  emoji: string;
  value: number;
  color: string;
}

export const QUICK_GIFTS: GiftItem[] = [
  { id: 'rose', name: 'Neon Rose', emoji: '🌹', value: 10, color: '#fb7185' },
  { id: 'mic_gold', name: 'Gold Mic', emoji: '🎙️', value: 50, color: '#fbbf24' },
  { id: 'sports_car', name: 'Cyber Drift', emoji: '🏎️', value: 120, color: '#22d3ee' },
  { id: 'rocket', name: 'Rocket', emoji: '🚀', value: 250, color: '#a78bfa' },
  { id: 'crown', name: 'Royal Crown', emoji: '👑', value: 500, color: '#f59e0b' },
];

export const DEFAULT_ROOM_ID = 'ZIBBI-LIVE';

export const DEFAULT_RULES = [
  'Respect every speaker and listener — good vibes only.',
  'Mute your mic when not speaking to keep voice clarity crisp.',
  'No spam on chat or soundboard; follow host queue calls.',
  'Moderation actions apply strictly within this Room ID.',
];

export const BOT_NAMES = [
  'Aarav',
  'Priya',
  'Kabir',
  'Meera',
  'Rohan',
  'Ananya',
  'Dev',
  'Sanya',
  'Vikram',
  'Nisha',
  'Zara',
  'Arjun',
];

export const BOT_CHAT_LINES = [
  'This vibe is unreal tonight 🔥',
  'Who wants to sing next on Seat 2?',
  'Drop the synthwave track please! 🪩',
  'Audio sounds super crisp right now 👌',
  'Let’s kick off a PK battle!',
  'Shoutout to everyone tuning in from mobile 📱',
  'Saving my seat request for the next round 🎤',
  'That airhorn caught me off guard 😂',
  'Welcome to the VIP lounge everyone ✨',
  'Can someone roll the dice for truth or dare?',
];

export const SOUNDBOARD_COOLDOWN_MS = 5000;

export const ROLE_ORDER: Record<string, number> = {
  owner: 0,
  deputy: 1,
  admin: 2,
  member: 3,
};

export function getThemeConfig(themeId: ThemeId): ThemeConfig {
  return ROOM_THEMES.find((t) => t.id === themeId) ?? ROOM_THEMES[0];
}

export function formatRoomId(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 16);
}
