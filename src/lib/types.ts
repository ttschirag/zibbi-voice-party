export type RoomRole = 'owner' | 'deputy' | 'admin' | 'member';

export type StageLayout = 9 | 12 | 2;

export type SeatMode = 'free' | 'approval';

export type AudioQualityMode = 'normal' | 'hq';

export type SlowModeSec = 0 | 5 | 10;

export type ThemeId = 'midnight' | 'cyber' | 'velvet' | 'ocean' | 'aurora';

export type ReactionKind =
  | 'heart'
  | 'fire'
  | 'laugh'
  | 'clap'
  | 'crown'
  | 'dice'
  | 'coin'
  | 'rps';

export type SoundEffectId =
  | 'applause'
  | 'laughter'
  | 'cheer'
  | 'drumroll'
  | 'airhorn'
  | 'crickets';

export type ConnectionStatus = 'connecting' | 'ws' | 'polling' | 'reconnecting' | 'local';

export interface Participant {
  id: string;
  name: string;
  avatarId: string;
  role: RoomRole;
  vipLevel: number; // 0 = guest, 1-8 = VIP tiers
  isBot?: boolean;
  botSpeaking?: boolean;
  joinedAt: number;
  lastSeen: number;
  mutedByStaff: boolean;
  isSelfMuted: boolean;
  seatIndex: number | null;
  charmScore: number;
}

export interface SeatState {
  index: number; // 0 is Host/Owner Throne
  locked: boolean;
  occupantId: string | null;
  mutedByStaff: boolean;
  charmScore: number;
}

export interface SeatRequest {
  userId: string;
  userName: string;
  avatarId: string;
  vipLevel: number;
  preferredSeat: number | null;
  requestedAt: number;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  durationSec: number;
  accentColor: string;
  isCustom?: boolean;
}

export interface MusicState {
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  isPlaying: boolean;
  startedAt: number;
  offsetSec: number;
  durationSec: number;
  controllerId: string | null;
}

export interface PKBattleState {
  active: boolean;
  mode: 'sides' | 'seats';
  leftLabel: string;
  rightLabel: string;
  leftSeatIndex: number | null;
  rightSeatIndex: number | null;
  leftScore: number;
  rightScore: number;
  startedAt: number;
  endsAt: number;
  winner: 'left' | 'right' | 'tie' | null;
}

export interface EventBanner {
  id: string;
  title: string;
  scheduledFor: string;
  createdByName: string;
  createdAt: number;
}

export interface GiftPayload {
  id: string;
  name: string;
  emoji: string;
  count: number;
  targetName: string;
  targetId?: string;
  targetSeatIndex?: number | null;
  value: number;
  senderName: string;
  senderAvatarId: string;
  senderVipLevel: number;
}

export interface RedEnvelopeClaim {
  userId: string;
  userName: string;
  coins: number;
}

export interface RedEnvelopePayload {
  id: string;
  senderName: string;
  note: string;
  totalCoins: number;
  totalSlots: number;
  claims: RedEnvelopeClaim[];
}

export interface ChatMessage {
  id: string;
  kind: 'text' | 'system' | 'join' | 'sticker' | 'gift' | 'red_envelope';
  senderId: string;
  senderName: string;
  senderAvatarId: string;
  senderRole: RoomRole;
  senderVipLevel: number;
  text: string;
  mentions?: string[];
  stickerId?: string;
  gift?: GiftPayload;
  envelope?: RedEnvelopePayload;
  timestamp: number;
}

export interface SeatReactionEvent {
  id: string;
  seatIndex: number;
  userId: string;
  userName: string;
  kind: ReactionKind;
  result?: string;
  timestamp: number;
}

export interface VipEntranceEvent {
  id: string;
  userId: string;
  userName: string;
  avatarId: string;
  vipLevel: number;
  role: RoomRole;
  timestamp: number;
}

export interface SoundboardEvent {
  id: string;
  effectId: SoundEffectId;
  userId: string;
  userName: string;
  timestamp: number;
}

export interface WebRTCSignalPayload {
  signalId?: string;
  fromId: string;
  toId: string;
  kind: 'offer' | 'answer' | 'ice' | 'request-audio';
  data?: unknown;
}

export interface RoomSnapshot {
  roomId: string;
  title: string;
  welcomeMessage: string;
  rules: string[];
  themeId: ThemeId;
  layout: StageLayout;
  seatMode: SeatMode;
  audioMode: AudioQualityMode;
  autoHqQuality: boolean;
  hasPasscode: boolean;
  passcode?: string | null; // only populated for owner in sanitized view
  heatScore: number;
  ownerId: string | null;
  ownerName: string;
  soundboardEnabledForGuests: boolean;
  slowModeSec: SlowModeSec;
  textChatMuted: boolean;
  participants: Record<string, Participant>;
  seats: SeatState[];
  seatQueue: SeatRequest[];
  bannedIds: string[];
  music: MusicState;
  pkBattle: PKBattleState | null;
  eventBanner: EventBanner | null;
  chat: ChatMessage[];
  seq: number;
  createdAt: number;
  updatedAt: number;
}

export type ServerEvent =
  | { type: 'snapshot'; eventId: string; seq: number; room: RoomSnapshot }
  | { type: 'reaction'; eventId: string; seq: number; reaction: SeatReactionEvent }
  | { type: 'soundboard'; eventId: string; seq: number; sfx: SoundboardEvent }
  | { type: 'vip_entrance'; eventId: string; seq: number; entrance: VipEntranceEvent }
  | { type: 'gift_banner'; eventId: string; seq: number; gift: GiftPayload }
  | { type: 'signal'; eventId: string; roomId: string; signal: WebRTCSignalPayload }
  | { type: 'kicked'; eventId: string; targetId: string; byName: string; reason?: string }
  | { type: 'banned'; eventId: string; targetId: string; byName: string }
  | { type: 'invited_to_seat'; eventId: string; targetId: string; seatIndex: number; byName: string }
  | { type: 'toast'; eventId: string; targetId?: string; message: string; level?: 'info' | 'warn' | 'success' | 'error' }
  | { type: 'action_ack'; eventId: string; requestId: string; result: RoomActionResult }
  | { type: 'error'; eventId: string; code?: string; message: string };

export interface RoomRestorePayload {
  seatIndex?: number | null;
  isSelfMuted?: boolean;
  roleHint?: RoomRole;
  roomSettings?: {
    title?: string;
    welcomeMessage?: string;
    rules?: string[];
    themeId?: ThemeId;
    layout?: StageLayout;
    seatMode?: SeatMode;
    audioMode?: AudioQualityMode;
    autoHqQuality?: boolean;
    soundboardEnabledForGuests?: boolean;
    slowModeSec?: SlowModeSec;
    textChatMuted?: boolean;
    passcode?: string | null;
  };
}

export interface RoomActionPayload {
  roomId: string;
  actorId: string;
  actorName?: string;
  actorAvatarId?: string;
  actorVipLevel?: number;
  passcode?: string;
  action:
    | {
        type: 'join_room';
        name: string;
        avatarId: string;
        vipLevel?: number;
        isCreate?: boolean;
        isSilentReconnect?: boolean;
        title?: string;
        passcode?: string;
        restore?: RoomRestorePayload;
      }
    | { type: 'leave_room' }
    | { type: 'heartbeat' }
    | { type: 'take_seat'; seatIndex: number }
    | { type: 'leave_seat' }
    | { type: 'request_seat'; preferredSeat: number | null }
    | { type: 'cancel_seat_request' }
    | { type: 'approve_seat_request'; userId: string; seatIndex?: number }
    | { type: 'reject_seat_request'; userId: string }
    | { type: 'toggle_self_mute'; muted?: boolean }
    | { type: 'staff_mute_seat'; seatIndex: number; muted: boolean }
    | { type: 'lock_seat'; seatIndex: number; locked: boolean }
    | { type: 'invite_to_seat'; userId: string; seatIndex?: number }
    | { type: 'remove_from_seat'; userId: string }
    | { type: 'move_seat'; userId: string; toSeatIndex: number }
    | { type: 'set_role'; userId: string; role: RoomRole }
    | { type: 'kick_user'; userId: string }
    | { type: 'ban_user'; userId: string }
    | { type: 'unban_user'; userId: string }
    | { type: 'update_settings'; title?: string; welcomeMessage?: string; rules?: string[]; themeId?: ThemeId; layout?: StageLayout; seatMode?: SeatMode; audioMode?: AudioQualityMode; autoHqQuality?: boolean; passcode?: string | null; soundboardEnabledForGuests?: boolean; slowModeSec?: SlowModeSec; textChatMuted?: boolean }
    | { type: 'set_event_banner'; title: string; scheduledFor: string }
    | { type: 'clear_event_banner' }
    | { type: 'send_chat'; text: string }
    | { type: 'send_sticker'; stickerId: string }
    | { type: 'send_gift'; giftId: string; count: number; targetId?: string }
    | { type: 'drop_red_envelope'; note: string; totalCoins: number; totalSlots: number }
    | { type: 'claim_red_envelope'; envelopeId: string }
    | { type: 'seat_reaction'; kind: ReactionKind }
    | { type: 'play_sfx'; effectId: SoundEffectId }
    | { type: 'music_control'; trackId?: string; trackTitle?: string; trackArtist?: string; durationSec?: number; isPlaying?: boolean; offsetSec?: number }
    | { type: 'start_pk'; mode: 'sides' | 'seats'; durationSec: number; leftSeatIndex?: number | null; rightSeatIndex?: number | null; leftLabel?: string; rightLabel?: string }
    | { type: 'stop_pk' }
    | { type: 'vote_pk'; side: 'left' | 'right'; amount?: number }
    | { type: 'spawn_bot'; mode: 'listener' | 'speaker'; name?: string; vipLevel?: number }
    | { type: 'toggle_bot_speaking'; botId?: string }
    | { type: 'simulate_vip_entrance' }
    | { type: 'simulate_bot_chat' }
    | { type: 'simulate_bot_reaction' }
    | { type: 'clear_bots' };
}

export interface RoomActionResult {
  ok: boolean;
  code?: string;
  error?: string;
  room?: RoomSnapshot;
  events?: ServerEvent[];
}
