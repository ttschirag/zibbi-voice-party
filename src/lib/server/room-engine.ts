import crypto from 'node:crypto';
import {
  BOT_CHAT_LINES,
  BOT_NAMES,
  BUILT_IN_TRACKS,
  DEFAULT_ROOM_ID,
  DEFAULT_RULES,
  PARTY_STICKERS,
  QUICK_GIFTS,
  ROLE_ORDER,
  SOUNDBOARD_COOLDOWN_MS,
  formatRoomId,
} from '../constants';
import { AVATAR_PRESETS } from '../avatars';
import type {
  AudioQualityMode,
  ChatMessage,
  Participant,
  RoomActionPayload,
  RoomActionResult,
  RoomRole,
  RoomSnapshot,
  SeatState,
  ServerEvent,
  StageLayout,
} from '../types';

export interface RoomRuntime {
  state: RoomSnapshot;
  events: Array<{ seq: number; targetId?: string; event: ServerEvent; ts: number }>;
  sfxCooldowns: Map<string, number>;
  chatCooldowns: Map<string, number>;
  lastActiveAt: number;
}

const MAX_CHAT = 160;
const MAX_EVENTS = 180;
const STALE_USER_MS = 20 * 60_000;

export function makeId(prefix = 'ev'): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

export function createSeats(count: StageLayout, existing: SeatState[] = []): { seats: SeatState[]; evictedUserIds: string[] } {
  const byIndex = new Map<number, SeatState>();
  for (const s of existing) byIndex.set(s.index, s);
  const seats: SeatState[] = [];
  for (let i = 0; i < count; i++) {
    const prev = byIndex.get(i);
    seats.push(
      prev
        ? { ...prev, index: i }
        : {
            index: i,
            locked: false,
            occupantId: null,
            mutedByStaff: false,
            charmScore: 0,
          },
    );
  }
  const evictedUserIds: string[] = [];
  for (const s of existing) {
    if (s.index >= count && s.occupantId) {
      evictedUserIds.push(s.occupantId);
    }
  }
  return { seats, evictedUserIds };
}

export function createInitialRoom(rawRoomId: string, opts?: { title?: string; ownerId?: string; ownerName?: string; passcode?: string | null }): RoomRuntime {
  const roomId = formatRoomId(rawRoomId) || DEFAULT_ROOM_ID;
  const now = Date.now();
  const isDefault = roomId === DEFAULT_ROOM_ID;
  const firstTrack = BUILT_IN_TRACKS[0];

  const { seats } = createSeats(9);

  const welcomeMsg: ChatMessage = {
    id: makeId('sys'),
    kind: 'system',
    senderId: 'system',
    senderName: 'Zibbi',
    senderAvatarId: 'nova',
    senderRole: 'owner',
    senderVipLevel: 8,
    text: isDefault
      ? 'Welcome to Zibbi Neon Lounge! Tap any open mic seat to go live, or open Demo Lab to simulate guests, gifts & red envelopes.'
      : `Room ${roomId} is live! Share the invite link or ID so friends can join from mobile, tablet, or desktop.`,
    timestamp: now,
  };

  const state: RoomSnapshot = {
    roomId,
    title: opts?.title?.trim().slice(0, 48) || (isDefault ? 'Zibbi Neon Lounge' : `Party Room ${roomId}`),
    welcomeMessage: isDefault
      ? 'Drop in, grab a mic seat, vibe to live beats, and keep the energy electric.'
      : 'Welcome! Be kind, respect speakers, and enjoy the live audio lounge.',
    rules: [...DEFAULT_RULES],
    themeId: 'midnight',
    layout: 9,
    seatMode: 'free',
    audioMode: 'hq',
    autoHqQuality: true,
    hasPasscode: Boolean(opts?.passcode && /^\d{4}$/.test(opts.passcode)),
    passcode: opts?.passcode && /^\d{4}$/.test(opts.passcode) ? opts.passcode : null,
    heatScore: isDefault ? 1280 : 100,
    ownerId: opts?.ownerId ?? null,
    ownerName: opts?.ownerName ?? 'Room Host',
    soundboardEnabledForGuests: true,
    slowModeSec: 0,
    textChatMuted: false,
    participants: {},
    seats,
    seatQueue: [],
    bannedIds: [],
    music: {
      trackId: firstTrack.id,
      trackTitle: firstTrack.title,
      trackArtist: firstTrack.artist,
      isPlaying: false,
      startedAt: now,
      offsetSec: 0,
      durationSec: firstTrack.durationSec,
      controllerId: null,
    },
    pkBattle: null,
    eventBanner: isDefault
      ? {
          id: makeId('evt'),
          title: 'Open Mic Showcase & Live PK Tonight',
          scheduledFor: 'Live Now • Demo Ready',
          createdByName: 'Zibbi Host',
          createdAt: now,
        }
      : null,
    chat: [welcomeMsg],
    seq: 1,
    createdAt: now,
    updatedAt: now,
  };

  return {
    state,
    events: [],
    sfxCooldowns: new Map(),
    chatCooldowns: new Map(),
    lastActiveAt: now,
  };
}

export function sanitizeRoomForUser(room: RoomSnapshot, viewerId?: string): RoomSnapshot {
  const isOwner = viewerId && room.ownerId === viewerId;
  return {
    ...room,
    audioMode: room.audioMode ?? 'hq',
    autoHqQuality: room.autoHqQuality ?? true,
    passcode: isOwner ? room.passcode ?? null : null,
    hasPasscode: Boolean(room.passcode),
    participants: { ...room.participants },
    seats: room.seats.map((s) => ({ ...s })),
    seatQueue: room.seatQueue.map((q) => ({ ...q })),
    bannedIds: isOwner || (viewerId && isStaff(room.participants[viewerId]?.role)) ? [...room.bannedIds] : [],
    chat: room.chat.slice(-MAX_CHAT),
  };
}

export function isStaff(role?: RoomRole): boolean {
  return role === 'owner' || role === 'deputy' || role === 'admin';
}

export function isDeputyOrHigher(role?: RoomRole): boolean {
  return role === 'owner' || role === 'deputy';
}

export function canModerateTarget(actorRole: RoomRole, targetRole: RoomRole): boolean {
  const a = ROLE_ORDER[actorRole] ?? 3;
  const t = ROLE_ORDER[targetRole] ?? 3;
  return a < t;
}

function pushChat(room: RoomSnapshot, msg: Omit<ChatMessage, 'id' | 'timestamp'>): ChatMessage {
  const full: ChatMessage = {
    ...msg,
    id: makeId('msg'),
    timestamp: Date.now(),
  };
  room.chat.push(full);
  if (room.chat.length > MAX_CHAT) {
    room.chat = room.chat.slice(-MAX_CHAT);
  }
  return full;
}

function pushSystemLog(room: RoomSnapshot, text: string): ChatMessage {
  return pushChat(room, {
    kind: 'system',
    senderId: 'system',
    senderName: 'System',
    senderAvatarId: 'nova',
    senderRole: 'owner',
    senderVipLevel: 0,
    text,
  });
}

function clearUserFromSeats(room: RoomSnapshot, userId: string): number | null {
  let cleared: number | null = null;
  for (const s of room.seats) {
    if (s.occupantId === userId) {
      s.occupantId = null;
      s.mutedByStaff = false;
      cleared = s.index;
    }
  }
  const p = room.participants[userId];
  if (p) {
    p.seatIndex = null;
    p.mutedByStaff = false;
    p.botSpeaking = false;
  }
  return cleared;
}

function seatUser(room: RoomSnapshot, userId: string, seatIndex: number): boolean {
  const targetSeat = room.seats[seatIndex];
  const user = room.participants[userId];
  if (!targetSeat || !user) return false;
  if (targetSeat.occupantId && targetSeat.occupantId !== userId) return false;
  clearUserFromSeats(room, userId);
  targetSeat.occupantId = userId;
  targetSeat.mutedByStaff = false;
  user.seatIndex = seatIndex;
  user.mutedByStaff = false;
  user.isSelfMuted = false;
  room.seatQueue = room.seatQueue.filter((q) => q.userId !== userId);
  return true;
}

function findFirstOpenSeat(room: RoomSnapshot, allowHostSeat: boolean): number | null {
  const start = allowHostSeat ? 0 : 1;
  for (let i = start; i < room.seats.length; i++) {
    if (!room.seats[i].locked && !room.seats[i].occupantId) return i;
  }
  if (!allowHostSeat && !room.seats[0]?.locked && !room.seats[0]?.occupantId) {
    return null;
  }
  return null;
}

export function extractMentions(room: RoomSnapshot, text: string): string[] {
  const matches = text.match(/@([A-Za-z0-9_.-]+)/g);
  if (!matches) return [];
  const lowerNames = new Set(Object.values(room.participants).map((p) => p.name.toLowerCase()));
  const found = new Set<string>();
  for (const m of matches) {
    const clean = m.slice(1);
    if (lowerNames.has(clean.toLowerCase())) {
      found.add(clean);
    }
  }
  return Array.from(found);
}

export function checkTimersAndPresence(
  runtime: RoomRuntime,
  isUserConnected?: (userId: string) => boolean,
): boolean {
  const now = Date.now();
  let changed = false;
  const room = runtime.state;

  // Check PK Battle expiry
  if (room.pkBattle && room.pkBattle.active && now >= room.pkBattle.endsAt) {
    room.pkBattle.active = false;
    if (room.pkBattle.leftScore > room.pkBattle.rightScore) {
      room.pkBattle.winner = 'left';
    } else if (room.pkBattle.rightScore > room.pkBattle.leftScore) {
      room.pkBattle.winner = 'right';
    } else {
      room.pkBattle.winner = 'tie';
    }
    const summary =
      room.pkBattle.winner === 'tie'
        ? `PK Battle ended in a tie (${room.pkBattle.leftScore} - ${room.pkBattle.rightScore})!`
        : `PK Battle Winner: ${room.pkBattle.winner === 'left' ? room.pkBattle.leftLabel : room.pkBattle.rightLabel} (${room.pkBattle.leftScore} vs ${room.pkBattle.rightScore})!`;
    pushSystemLog(room, summary);
    changed = true;
  }

  // Prune stale human participants (never bots or currently connected sockets)
  for (const p of Object.values(room.participants)) {
    if (p.isBot) continue;
    if (isUserConnected?.(p.id)) {
      p.lastSeen = now;
      continue;
    }
    if (now - p.lastSeen > STALE_USER_MS) {
      clearUserFromSeats(room, p.id);
      room.seatQueue = room.seatQueue.filter((q) => q.userId !== p.id);
      delete room.participants[p.id];
      changed = true;
    }
  }

  if (changed) {
    room.seq += 1;
    room.updatedAt = now;
  }
  return changed;
}

function recordEvent(runtime: RoomRuntime, event: ServerEvent, targetId?: string): void {
  runtime.events.push({ seq: runtime.state.seq, targetId, event, ts: Date.now() });
  if (runtime.events.length > MAX_EVENTS) {
    runtime.events = runtime.events.slice(-MAX_EVENTS);
  }
}

export function applyRoomAction(
  runtime: RoomRuntime,
  payload: RoomActionPayload,
  opts?: { isUserConnected?: (userId: string) => boolean },
): RoomActionResult {
  const now = Date.now();
  const room = runtime.state;
  const actorId = payload.actorId?.trim();
  if (!actorId) {
    return { ok: false, error: 'Missing actorId' };
  }

  checkTimersAndPresence(runtime, opts?.isUserConnected);
  runtime.lastActiveAt = now;

  const action = payload.action;
  const sideEvents: ServerEvent[] = [];
  let stateChanged = false;

  const getActor = (): Participant | undefined => room.participants[actorId];

  const actionsAllowedWithoutActor = new Set([
    'join_room',
    'leave_room',
    'cancel_seat_request',
    'spawn_bot',
    'toggle_bot_speaking',
    'simulate_vip_entrance',
    'simulate_bot_chat',
    'simulate_bot_reaction',
    'clear_bots',
  ]);
  if (!actionsAllowedWithoutActor.has(action.type) && !getActor()) {
    return {
      ok: false,
      code: 'NOT_IN_ROOM',
      error: 'Reconnecting to room...',
      room: sanitizeRoomForUser(room, actorId),
    };
  }

  const emitSnapshot = () => {
    room.seq += 1;
    room.updatedAt = now;
    const snapEvent: ServerEvent = {
      type: 'snapshot',
      eventId: makeId('snap'),
      seq: room.seq,
      room: sanitizeRoomForUser(room),
    };
    recordEvent(runtime, snapEvent);
    sideEvents.push(snapEvent);
  };

  switch (action.type) {
    case 'join_room': {
      if (room.bannedIds.includes(actorId)) {
        return { ok: false, code: 'ROOM_BANNED', error: 'You are banned from this room.' };
      }

      const existing = room.participants[actorId];
      const isFreshEmptyRoom = room.ownerId === null && Object.keys(room.participants).length === 0;
      const isExistingOwner = room.ownerId === actorId;
      const providedCode = (action.passcode ?? payload.passcode ?? '').trim();

      if (room.passcode && !isExistingOwner && !existing && providedCode !== room.passcode) {
        return {
          ok: false,
          code: 'PASSCODE_REQUIRED',
          error: providedCode ? 'Incorrect 4-digit room passcode.' : 'This room requires a 4-digit passcode.',
        };
      }

      const cleanName = (action.name || payload.actorName || 'Guest').trim().slice(0, 24) || 'Guest';
      const avatarId = action.avatarId || payload.actorAvatarId || 'nova';
      const requestedVip = typeof action.vipLevel === 'number' ? Math.max(0, Math.min(8, Math.floor(action.vipLevel))) : 0;
      const restore = action.restore;
      const isSilentReconnect = Boolean(action.isSilentReconnect);

      // Assign Owner if fresh room, matching ownerId, explicit create, or silent owner restore on recycled container
      let role: RoomRole = existing?.role ?? 'member';
      const canRestoreOwner = room.ownerId === null && restore?.roleHint === 'owner';
      const shouldClaimOwner = isSilentReconnect
        ? room.ownerId === actorId || canRestoreOwner
        : room.ownerId === null || action.isCreate || room.ownerId === actorId;
      if (shouldClaimOwner) {
        room.ownerId = actorId;
        room.ownerName = cleanName;
        role = 'owner';
      } else if (isSilentReconnect && !existing && restore?.roleHint && (restore.roleHint === 'deputy' || restore.roleHint === 'admin')) {
        // Do not escalate privileges in an occupied room owned by someone else
        role = 'member';
      }

      // Restore room settings ONLY when recovering a freshly created/recycled room with no owner yet
      if ((isFreshEmptyRoom || canRestoreOwner) && restore?.roomSettings) {
        const rs = restore.roomSettings;
        if (rs.title?.trim()) room.title = rs.title.trim().slice(0, 48);
        if (rs.welcomeMessage !== undefined) room.welcomeMessage = rs.welcomeMessage.trim().slice(0, 180);
        if (Array.isArray(rs.rules) && rs.rules.length > 0) {
          room.rules = rs.rules.map((r) => r.trim().slice(0, 120)).filter(Boolean).slice(0, 8);
        }
        if (rs.themeId) room.themeId = rs.themeId;
        if (rs.layout && (rs.layout === 9 || rs.layout === 12 || rs.layout === 2) && rs.layout !== room.layout) {
          const { seats } = createSeats(rs.layout, room.seats);
          room.seats = seats;
          room.layout = rs.layout;
        }
        if (rs.seatMode === 'free' || rs.seatMode === 'approval') room.seatMode = rs.seatMode;
        if (rs.audioMode === 'normal' || rs.audioMode === 'hq') room.audioMode = rs.audioMode;
        if (typeof rs.autoHqQuality === 'boolean') room.autoHqQuality = rs.autoHqQuality;
        if (typeof rs.soundboardEnabledForGuests === 'boolean') {
          room.soundboardEnabledForGuests = rs.soundboardEnabledForGuests;
        }
        if (rs.slowModeSec === 0 || rs.slowModeSec === 5 || rs.slowModeSec === 10) {
          room.slowModeSec = rs.slowModeSec;
        }
        if (typeof rs.textChatMuted === 'boolean') room.textChatMuted = rs.textChatMuted;
        if (rs.passcode && /^\d{4}$/.test(rs.passcode)) {
          room.passcode = rs.passcode;
          room.hasPasscode = true;
        }
      }

      if (action.title && role === 'owner' && !isSilentReconnect) {
        room.title = action.title.trim().slice(0, 48) || room.title;
      }

      if (!existing) {
        const participant: Participant = {
          id: actorId,
          name: cleanName,
          avatarId,
          role,
          vipLevel: role === 'owner' ? Math.max(requestedVip, 6) : requestedVip,
          joinedAt: now,
          lastSeen: now,
          mutedByStaff: false,
          isSelfMuted: Boolean(isSilentReconnect && restore?.isSelfMuted),
          seatIndex: null, // Strict Audio Role Separation: enter as silent listener unless restoring an approved seat
          charmScore: 0,
        };
        room.participants[actorId] = participant;

        // Safely restore previous seat during transparent reconnect if seat is available & allowed
        if (isSilentReconnect && typeof restore?.seatIndex === 'number') {
          const seatIdx = restore.seatIndex;
          const targetSeat = room.seats[seatIdx];
          const canSeatHost = seatIdx !== 0 || isDeputyOrHigher(role);
          const freeMicOrStaff = room.seatMode === 'free' || isStaff(role);
          if (targetSeat && !targetSeat.occupantId && !targetSeat.locked && canSeatHost && freeMicOrStaff) {
            seatUser(room, actorId, seatIdx);
            participant.isSelfMuted = Boolean(restore.isSelfMuted);
          }
        }

        if (!isSilentReconnect) {
          room.heatScore += 15;
          pushChat(room, {
            kind: 'join',
            senderId: actorId,
            senderName: cleanName,
            senderAvatarId: avatarId,
            senderRole: role,
            senderVipLevel: participant.vipLevel,
            text: `entered the room`,
          });

          if (participant.vipLevel >= 2 || role !== 'member') {
            const entranceEvent: ServerEvent = {
              type: 'vip_entrance',
              eventId: makeId('vip'),
              seq: room.seq + 1,
              entrance: {
                id: makeId('ent'),
                userId: actorId,
                userName: cleanName,
                avatarId,
                vipLevel: participant.vipLevel,
                role,
                timestamp: now,
              },
            };
            sideEvents.push(entranceEvent);
            recordEvent(runtime, entranceEvent);
          }
        }
      } else {
        existing.name = cleanName;
        existing.avatarId = avatarId;
        existing.lastSeen = now;
        existing.role = role;
        if (role === 'owner') {
          room.ownerName = cleanName;
        }
      }

      stateChanged = true;
      break;
    }

    case 'leave_room': {
      const p = getActor();
      if (p) {
        clearUserFromSeats(room, actorId);
        room.seatQueue = room.seatQueue.filter((q) => q.userId !== actorId);
        pushSystemLog(room, `${p.name} left the room.`);
        delete room.participants[actorId];
        stateChanged = true;
      }
      break;
    }

    case 'heartbeat': {
      const p = getActor();
      if (!p) {
        return {
          ok: false,
          code: 'NOT_IN_ROOM',
          error: 'Not in room.',
          room: sanitizeRoomForUser(room, actorId),
          events: sideEvents,
        };
      }
      p.lastSeen = now;
      return {
        ok: true,
        room: sanitizeRoomForUser(room, actorId),
        events: sideEvents,
      };
    }

    case 'take_seat': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      const seat = room.seats[action.seatIndex];
      if (!seat) return { ok: false, error: 'Invalid seat.' };
      if (seat.locked && !isStaff(actor.role)) {
        return { ok: false, error: 'This seat is locked by room staff.' };
      }
      if (seat.occupantId && seat.occupantId !== actorId) {
        return { ok: false, error: 'Seat is already occupied.' };
      }
      if (action.seatIndex === 0 && !isDeputyOrHigher(actor.role) && room.ownerId && room.ownerId !== actorId) {
        return { ok: false, error: 'Seat 0 is reserved for the Host / Deputy.' };
      }
      if (room.seatMode === 'approval' && !isStaff(actor.role)) {
        return { ok: false, code: 'APPROVAL_REQUIRED', error: 'Approval-only mode is on. Request a seat instead.' };
      }
      seatUser(room, actorId, action.seatIndex);
      pushSystemLog(room, `${actor.name} took Seat ${action.seatIndex === 0 ? 'Host' : action.seatIndex}.`);
      stateChanged = true;
      break;
    }

    case 'leave_seat': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Not in room.' };
      const prevSeat = clearUserFromSeats(room, actorId);
      if (prevSeat !== null) {
        pushSystemLog(room, `${actor.name} stepped off Seat ${prevSeat === 0 ? 'Host' : prevSeat}.`);
        stateChanged = true;
      }
      break;
    }

    case 'request_seat': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      if (actor.seatIndex !== null) return { ok: false, error: 'You are already seated.' };
      if (!room.seatQueue.some((q) => q.userId === actorId)) {
        room.seatQueue.push({
          userId: actorId,
          userName: actor.name,
          avatarId: actor.avatarId,
          vipLevel: actor.vipLevel,
          preferredSeat: action.preferredSeat,
          requestedAt: now,
        });
        pushSystemLog(room, `${actor.name} requested a mic seat.`);
        stateChanged = true;
      }
      break;
    }

    case 'cancel_seat_request': {
      const before = room.seatQueue.length;
      room.seatQueue = room.seatQueue.filter((q) => q.userId !== actorId);
      if (room.seatQueue.length !== before) stateChanged = true;
      break;
    }

    case 'approve_seat_request': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };
      const target = room.participants[action.userId];
      if (!target) {
        room.seatQueue = room.seatQueue.filter((q) => q.userId !== action.userId);
        stateChanged = true;
        break;
      }
      const req = room.seatQueue.find((q) => q.userId === action.userId);
      const seatIndex =
        typeof action.seatIndex === 'number' && !room.seats[action.seatIndex]?.occupantId && !room.seats[action.seatIndex]?.locked
          ? action.seatIndex
          : req?.preferredSeat !== null &&
              req?.preferredSeat !== undefined &&
              !room.seats[req.preferredSeat]?.occupantId &&
              !room.seats[req.preferredSeat]?.locked
            ? req.preferredSeat
            : findFirstOpenSeat(room, isDeputyOrHigher(target.role));

      if (seatIndex === null) {
        return { ok: false, error: 'No open unlocked seat available.' };
      }
      seatUser(room, target.id, seatIndex);
      pushSystemLog(room, `${actor.name} approved ${target.name} to Seat ${seatIndex === 0 ? 'Host' : seatIndex}.`);
      const invEvent: ServerEvent = {
        type: 'invited_to_seat',
        eventId: makeId('inv'),
        targetId: target.id,
        seatIndex,
        byName: actor.name,
      };
      sideEvents.push(invEvent);
      recordEvent(runtime, invEvent, target.id);
      stateChanged = true;
      break;
    }

    case 'reject_seat_request': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };
      const target = room.participants[action.userId];
      room.seatQueue = room.seatQueue.filter((q) => q.userId !== action.userId);
      if (target) pushSystemLog(room, `${actor.name} declined ${target.name}'s seat request.`);
      stateChanged = true;
      break;
    }

    case 'toggle_self_mute': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Not in room.' };
      if (actor.mutedByStaff && action.muted === false) {
        return { ok: false, error: 'Your mic is muted by room staff.' };
      }
      actor.isSelfMuted = typeof action.muted === 'boolean' ? action.muted : !actor.isSelfMuted;
      stateChanged = true;
      break;
    }

    case 'staff_mute_seat': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };
      const seat = room.seats[action.seatIndex];
      if (!seat) return { ok: false, error: 'Invalid seat.' };
      seat.mutedByStaff = action.muted;
      if (seat.occupantId) {
        const target = room.participants[seat.occupantId];
        if (target && (target.id === actor.id || canModerateTarget(actor.role, target.role))) {
          target.mutedByStaff = action.muted;
          pushSystemLog(room, `${actor.name} ${action.muted ? 'muted' : 'unmuted'} ${target.name} (Seat ${action.seatIndex === 0 ? 'Host' : action.seatIndex}).`);
        } else if (target) {
          seat.mutedByStaff = target.mutedByStaff;
          return { ok: false, error: 'Cannot mute a higher-ranking host.' };
        }
      }
      stateChanged = true;
      break;
    }

    case 'lock_seat': {
      const actor = getActor();
      if (!actor || !isDeputyOrHigher(actor.role)) return { ok: false, error: 'Owner or Deputy permission required.' };
      const seat = room.seats[action.seatIndex];
      if (!seat) return { ok: false, error: 'Invalid seat.' };
      seat.locked = action.locked;
      if (action.locked && seat.occupantId) {
        const occupant = room.participants[seat.occupantId];
        if (occupant && occupant.role !== 'owner' && canModerateTarget(actor.role, occupant.role)) {
          clearUserFromSeats(room, occupant.id);
        }
      }
      pushSystemLog(room, `${actor.name} ${action.locked ? 'locked' : 'unlocked'} Seat ${action.seatIndex === 0 ? 'Host' : action.seatIndex}.`);
      stateChanged = true;
      break;
    }

    case 'invite_to_seat': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };
      const target = room.participants[action.userId];
      if (!target) return { ok: false, error: 'User is not in the room.' };
      const seatIndex =
        typeof action.seatIndex === 'number' && !room.seats[action.seatIndex]?.occupantId && !room.seats[action.seatIndex]?.locked
          ? action.seatIndex
          : findFirstOpenSeat(room, isDeputyOrHigher(target.role));
      if (seatIndex === null) return { ok: false, error: 'No open unlocked seat available.' };
      seatUser(room, target.id, seatIndex);
      pushSystemLog(room, `${actor.name} invited ${target.name} to Seat ${seatIndex === 0 ? 'Host' : seatIndex}.`);
      const invEvent: ServerEvent = {
        type: 'invited_to_seat',
        eventId: makeId('inv'),
        targetId: target.id,
        seatIndex,
        byName: actor.name,
      };
      sideEvents.push(invEvent);
      recordEvent(runtime, invEvent, target.id);
      stateChanged = true;
      break;
    }

    case 'remove_from_seat': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };
      const target = room.participants[action.userId];
      if (!target) return { ok: false, error: 'User not found.' };
      if (target.id !== actor.id && !canModerateTarget(actor.role, target.role)) {
        return { ok: false, error: 'Cannot remove a higher-ranking host.' };
      }
      const prev = clearUserFromSeats(room, target.id);
      if (prev !== null) {
        pushSystemLog(room, `${actor.name} removed ${target.name} from Seat ${prev === 0 ? 'Host' : prev}.`);
        stateChanged = true;
      }
      break;
    }

    case 'move_seat': {
      const actor = getActor();
      if (!actor || !isDeputyOrHigher(actor.role)) return { ok: false, error: 'Owner or Deputy permission required.' };
      const target = room.participants[action.userId];
      const dest = room.seats[action.toSeatIndex];
      if (!target || !dest) return { ok: false, error: 'Invalid user or destination seat.' };
      if (dest.occupantId || dest.locked) return { ok: false, error: 'Destination seat is occupied or locked.' };
      seatUser(room, target.id, action.toSeatIndex);
      pushSystemLog(room, `${actor.name} moved ${target.name} to Seat ${action.toSeatIndex === 0 ? 'Host' : action.toSeatIndex}.`);
      stateChanged = true;
      break;
    }

    case 'set_role': {
      const actor = getActor();
      if (!actor || actor.role !== 'owner') return { ok: false, error: 'Only the Room Owner can assign roles.' };
      const target = room.participants[action.userId];
      if (!target) return { ok: false, error: 'User not found.' };
      if (target.id === actor.id) return { ok: false, error: 'Owner cannot change own role.' };
      if (action.role === 'owner') return { ok: false, error: 'Cannot appoint a second owner.' };
      target.role = action.role;
      const roleLabel = action.role === 'deputy' ? 'Deputy Owner' : action.role === 'admin' ? 'Room Admin' : 'Listener';
      pushSystemLog(room, `${actor.name} set ${target.name}'s role to ${roleLabel}.`);
      stateChanged = true;
      break;
    }

    case 'kick_user': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };
      const target = room.participants[action.userId];
      if (!target) return { ok: false, error: 'User not found.' };
      if (!canModerateTarget(actor.role, target.role)) return { ok: false, error: 'Insufficient role to kick this user.' };
      clearUserFromSeats(room, target.id);
      room.seatQueue = room.seatQueue.filter((q) => q.userId !== target.id);
      delete room.participants[target.id];
      pushSystemLog(room, `${actor.name} kicked ${target.name} from this room.`);
      const kickedEv: ServerEvent = {
        type: 'kicked',
        eventId: makeId('kick'),
        targetId: target.id,
        byName: actor.name,
      };
      sideEvents.push(kickedEv);
      recordEvent(runtime, kickedEv, target.id);
      stateChanged = true;
      break;
    }

    case 'ban_user': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };
      const target = room.participants[action.userId];
      if (!target) return { ok: false, error: 'User not found.' };
      if (!canModerateTarget(actor.role, target.role)) return { ok: false, error: 'Insufficient role to ban this user.' };
      clearUserFromSeats(room, target.id);
      room.seatQueue = room.seatQueue.filter((q) => q.userId !== target.id);
      if (!room.bannedIds.includes(target.id)) {
        room.bannedIds.push(target.id);
      }
      delete room.participants[target.id];
      pushSystemLog(room, `${actor.name} banned ${target.name} from Room ${room.roomId}.`);
      const bannedEv: ServerEvent = {
        type: 'banned',
        eventId: makeId('ban'),
        targetId: target.id,
        byName: actor.name,
      };
      sideEvents.push(bannedEv);
      recordEvent(runtime, bannedEv, target.id);
      stateChanged = true;
      break;
    }

    case 'unban_user': {
      const actor = getActor();
      if (!actor || !isDeputyOrHigher(actor.role)) return { ok: false, error: 'Owner or Deputy required.' };
      room.bannedIds = room.bannedIds.filter((id) => id !== action.userId);
      pushSystemLog(room, `${actor.name} lifted a room ban.`);
      stateChanged = true;
      break;
    }

    case 'update_settings': {
      const actor = getActor();
      if (!actor || !isStaff(actor.role)) return { ok: false, error: 'Staff permission required.' };

      if (action.title !== undefined || action.themeId !== undefined || action.passcode !== undefined || action.soundboardEnabledForGuests !== undefined) {
        if (actor.role !== 'owner') {
          return { ok: false, error: 'Only the Room Owner can change title, theme, passcode, or guest soundboard.' };
        }
      }
      if (action.layout !== undefined || action.seatMode !== undefined || action.audioMode !== undefined || action.autoHqQuality !== undefined) {
        if (!isDeputyOrHigher(actor.role)) {
          return { ok: false, error: 'Only Owner or Deputy can change seat layout, mic mode, or audio quality mode.' };
        }
      }

      if (action.title !== undefined) {
        const t = action.title.trim().slice(0, 48);
        if (t) {
          room.title = t;
          pushSystemLog(room, `${actor.name} renamed the room to "${t}".`);
        }
      }
      if (action.welcomeMessage !== undefined) {
        room.welcomeMessage = action.welcomeMessage.trim().slice(0, 180);
        pushSystemLog(room, `${actor.name} updated the welcome board.`);
      }
      if (action.rules !== undefined) {
        room.rules = action.rules.map((r) => r.trim().slice(0, 120)).filter(Boolean).slice(0, 8);
        pushSystemLog(room, `${actor.name} updated the Room Rules.`);
      }
      if (action.themeId !== undefined) {
        room.themeId = action.themeId;
        pushSystemLog(room, `${actor.name} switched the lounge theme.`);
      }
      if (action.layout !== undefined && action.layout !== room.layout) {
        const { seats, evictedUserIds } = createSeats(action.layout, room.seats);
        room.seats = seats;
        room.layout = action.layout;
        for (const uid of evictedUserIds) {
          if (room.participants[uid]) {
            room.participants[uid].seatIndex = null;
            room.participants[uid].mutedByStaff = false;
          }
        }
        pushSystemLog(room, `${actor.name} switched stage to ${action.layout}-Seat mode.`);
      }
      if (action.seatMode !== undefined && action.seatMode !== room.seatMode) {
        room.seatMode = action.seatMode;
        pushSystemLog(room, `${actor.name} set mic mode to ${action.seatMode === 'free' ? 'Free-Mic' : 'Approval Queue'}.`);
      }
      if (action.audioMode !== undefined) {
        const validMode: AudioQualityMode = action.audioMode === 'normal' ? 'normal' : 'hq';
        if (validMode !== room.audioMode) {
          room.audioMode = validMode;
          pushSystemLog(
            room,
            `${actor.name} switched Room Audio to ${validMode === 'hq' ? 'High Quality (48kHz HD Opus)' : 'Normal (24kHz Data Saver)'}.`,
          );
        }
      }
      if (action.autoHqQuality !== undefined && action.autoHqQuality !== room.autoHqQuality) {
        room.autoHqQuality = Boolean(action.autoHqQuality);
        pushSystemLog(
          room,
          `${actor.name} turned Auto-Convert to High Quality ${room.autoHqQuality ? 'ON' : 'OFF'}.`,
        );
      }
      if (action.passcode !== undefined) {
        if (!action.passcode) {
          room.passcode = null;
          room.hasPasscode = false;
          pushSystemLog(room, `${actor.name} removed the room passcode.`);
        } else if (/^\d{4}$/.test(action.passcode)) {
          room.passcode = action.passcode;
          room.hasPasscode = true;
          pushSystemLog(room, `${actor.name} enabled a 4-digit room passcode.`);
        } else {
          return { ok: false, error: 'Passcode must be exactly 4 digits.' };
        }
      }
      if (action.soundboardEnabledForGuests !== undefined) {
        room.soundboardEnabledForGuests = action.soundboardEnabledForGuests;
        pushSystemLog(room, `${actor.name} ${action.soundboardEnabledForGuests ? 'enabled' : 'disabled'} guest soundboard.`);
      }
      if (action.slowModeSec !== undefined) {
        room.slowModeSec = action.slowModeSec;
        pushSystemLog(room, `${actor.name} set chat slow-mode to ${action.slowModeSec === 0 ? 'Off' : `${action.slowModeSec}s`}.`);
      }
      if (action.textChatMuted !== undefined) {
        room.textChatMuted = action.textChatMuted;
        pushSystemLog(room, `${actor.name} ${action.textChatMuted ? 'muted' : 'unmuted'} listener text chat.`);
      }
      stateChanged = true;
      break;
    }

    case 'set_event_banner': {
      const actor = getActor();
      if (!actor || !isDeputyOrHigher(actor.role)) return { ok: false, error: 'Owner or Deputy required for event banners.' };
      const title = action.title.trim().slice(0, 72);
      const scheduledFor = action.scheduledFor.trim().slice(0, 40) || 'Coming Soon';
      if (!title) return { ok: false, error: 'Event title is required.' };
      room.eventBanner = {
        id: makeId('evt'),
        title,
        scheduledFor,
        createdByName: actor.name,
        createdAt: now,
      };
      pushSystemLog(room, `${actor.name} posted an event: "${title}" (${scheduledFor}).`);
      stateChanged = true;
      break;
    }

    case 'clear_event_banner': {
      const actor = getActor();
      if (!actor || !isDeputyOrHigher(actor.role)) return { ok: false, error: 'Owner or Deputy required.' };
      room.eventBanner = null;
      pushSystemLog(room, `${actor.name} removed the event banner.`);
      stateChanged = true;
      break;
    }

    case 'send_chat': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      if (room.textChatMuted && !isStaff(actor.role)) {
        return { ok: false, error: 'Text chat is currently muted by host.' };
      }
      if (room.slowModeSec > 0 && !isStaff(actor.role)) {
        const last = runtime.chatCooldowns.get(actorId) ?? 0;
        const waitMs = room.slowModeSec * 1000 - (now - last);
        if (waitMs > 0) {
          return { ok: false, code: 'SLOW_MODE', error: `Slow mode active. Wait ${Math.ceil(waitMs / 1000)}s.` };
        }
        runtime.chatCooldowns.set(actorId, now);
      }
      const clean = action.text.trim().slice(0, 280);
      if (!clean) return { ok: false, error: 'Empty message.' };
      const mentions = extractMentions(room, clean);
      pushChat(room, {
        kind: 'text',
        senderId: actorId,
        senderName: actor.name,
        senderAvatarId: actor.avatarId,
        senderRole: actor.role,
        senderVipLevel: actor.vipLevel,
        text: clean,
        mentions,
      });
      room.heatScore += 2;
      stateChanged = true;
      break;
    }

    case 'send_sticker': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      if (room.textChatMuted && !isStaff(actor.role)) {
        return { ok: false, error: 'Text chat is muted by host.' };
      }
      const sticker = PARTY_STICKERS.find((s) => s.id === action.stickerId);
      if (!sticker) return { ok: false, error: 'Unknown sticker.' };
      pushChat(room, {
        kind: 'sticker',
        senderId: actorId,
        senderName: actor.name,
        senderAvatarId: actor.avatarId,
        senderRole: actor.role,
        senderVipLevel: actor.vipLevel,
        text: sticker.label,
        stickerId: sticker.id,
      });
      room.heatScore += 4;
      stateChanged = true;
      break;
    }

    case 'send_gift': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      const gift = QUICK_GIFTS.find((g) => g.id === action.giftId) ?? QUICK_GIFTS[3];
      const count = Math.max(1, Math.min(99, Math.floor(action.count || 1)));
      const target =
        (action.targetId && room.participants[action.targetId]) ||
        Object.values(room.participants).find((p) => p.seatIndex !== null && p.id !== actorId) ||
        Object.values(room.participants).find((p) => p.seatIndex !== null) ||
        actor;
      const totalValue = gift.value * count;

      target.charmScore += totalValue;
      room.heatScore += totalValue;
      if (target.seatIndex !== null && room.seats[target.seatIndex]) {
        room.seats[target.seatIndex].charmScore += totalValue;
      }

      // Apply PK Battle score if active
      if (room.pkBattle && room.pkBattle.active) {
        if (room.pkBattle.mode === 'seats') {
          if (target.seatIndex === room.pkBattle.leftSeatIndex) room.pkBattle.leftScore += totalValue;
          else if (target.seatIndex === room.pkBattle.rightSeatIndex) room.pkBattle.rightScore += totalValue;
          else room.pkBattle.leftScore += Math.floor(totalValue / 2);
        } else if (target.seatIndex !== null) {
          if (target.seatIndex % 2 === 1 || target.seatIndex === 0) room.pkBattle.leftScore += totalValue;
          else room.pkBattle.rightScore += totalValue;
        }
      }

      const giftPayload = {
        id: makeId('gift'),
        name: gift.name,
        emoji: gift.emoji,
        count,
        targetName: target.name,
        targetId: target.id,
        targetSeatIndex: target.seatIndex,
        value: totalValue,
        senderName: actor.name,
        senderAvatarId: actor.avatarId,
        senderVipLevel: actor.vipLevel,
      };
      pushChat(room, {
        kind: 'gift',
        senderId: actorId,
        senderName: actor.name,
        senderAvatarId: actor.avatarId,
        senderRole: actor.role,
        senderVipLevel: actor.vipLevel,
        text: `sent ${gift.name} x${count} to ${target.name}`,
        gift: giftPayload,
      });
      const giftEv: ServerEvent = {
        type: 'gift_banner',
        eventId: makeId('gb'),
        seq: room.seq + 1,
        gift: giftPayload,
      };
      sideEvents.push(giftEv);
      recordEvent(runtime, giftEv);
      stateChanged = true;
      break;
    }

    case 'drop_red_envelope': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      const totalCoins = Math.max(50, Math.min(50000, Math.floor(action.totalCoins || 500)));
      const totalSlots = Math.max(2, Math.min(20, Math.floor(action.totalSlots || 5)));
      const note = (action.note || 'Lucky party envelope!').trim().slice(0, 60);
      const envId = makeId('env');
      pushChat(room, {
        kind: 'red_envelope',
        senderId: actorId,
        senderName: actor.name,
        senderAvatarId: actor.avatarId,
        senderRole: actor.role,
        senderVipLevel: actor.vipLevel,
        text: note,
        envelope: {
          id: envId,
          senderName: actor.name,
          note,
          totalCoins,
          totalSlots,
          claims: [],
        },
      });
      room.heatScore += 50;
      stateChanged = true;
      break;
    }

    case 'claim_red_envelope': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      const msg = room.chat.find((m) => m.kind === 'red_envelope' && m.envelope?.id === action.envelopeId);
      if (!msg || !msg.envelope) return { ok: false, error: 'Red envelope not found.' };
      const env = msg.envelope;
      if (env.claims.some((c) => c.userId === actorId)) {
        return { ok: false, error: 'You already claimed this envelope!' };
      }
      if (env.claims.length >= env.totalSlots) {
        return { ok: false, error: 'All envelopes have been claimed!' };
      }
      const alreadyClaimed = env.claims.reduce((acc, c) => acc + c.coins, 0);
      const remaining = Math.max(1, env.totalCoins - alreadyClaimed);
      const slotsLeft = env.totalSlots - env.claims.length;
      const winCoins =
        slotsLeft === 1
          ? remaining
          : Math.max(1, Math.min(remaining - (slotsLeft - 1), Math.floor((remaining / slotsLeft) * (0.55 + Math.random() * 0.9))));
      env.claims.push({ userId: actorId, userName: actor.name, coins: winCoins });
      actor.charmScore += Math.floor(winCoins / 2);
      room.heatScore += 10;
      pushSystemLog(room, `${actor.name} claimed ${winCoins} coins from ${env.senderName}'s Red Envelope!`);
      stateChanged = true;
      break;
    }

    case 'seat_reaction': {
      const actor = getActor();
      if (!actor || actor.seatIndex === null) {
        return { ok: false, error: 'Take a seat to trigger seat reactions.' };
      }
      let result: string | undefined;
      if (action.kind === 'dice') result = String(Math.floor(Math.random() * 6) + 1);
      else if (action.kind === 'coin') result = Math.random() < 0.5 ? 'Heads' : 'Tails';
      else if (action.kind === 'rps') {
        const opts = ['Rock', 'Paper', 'Scissors'];
        result = opts[Math.floor(Math.random() * opts.length)];
      }
      const reactionEv: ServerEvent = {
        type: 'reaction',
        eventId: makeId('rx'),
        seq: room.seq + 1,
        reaction: {
          id: makeId('rxi'),
          seatIndex: actor.seatIndex,
          userId: actorId,
          userName: actor.name,
          kind: action.kind,
          result,
          timestamp: now,
        },
      };
      if (result) {
        pushSystemLog(
          room,
          `${actor.name} (Seat ${actor.seatIndex === 0 ? 'Host' : actor.seatIndex}) rolled ${action.kind.toUpperCase()}: ${result}!`,
        );
        stateChanged = true;
      }
      room.heatScore += 3;
      sideEvents.push(reactionEv);
      recordEvent(runtime, reactionEv);
      if (!stateChanged) {
        room.seq += 1;
        return { ok: true, room: sanitizeRoomForUser(room, actorId), events: sideEvents };
      }
      break;
    }

    case 'play_sfx': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      if (!isStaff(actor.role) && actor.seatIndex === null) {
        return { ok: false, error: 'Only seated speakers or hosts can play sound effects.' };
      }
      if (!isStaff(actor.role) && !room.soundboardEnabledForGuests) {
        return { ok: false, error: 'Guest soundboard is currently disabled by Host.' };
      }
      const last = runtime.sfxCooldowns.get(actorId) ?? 0;
      const wait = SOUNDBOARD_COOLDOWN_MS - (now - last);
      if (wait > 0 && !isStaff(actor.role)) {
        return { ok: false, code: 'SFX_COOLDOWN', error: `Soundboard cooldown: ${Math.ceil(wait / 1000)}s` };
      }
      runtime.sfxCooldowns.set(actorId, now);
      const sfxEv: ServerEvent = {
        type: 'soundboard',
        eventId: makeId('sfx'),
        seq: room.seq + 1,
        sfx: {
          id: makeId('sfxi'),
          effectId: action.effectId,
          userId: actorId,
          userName: actor.name,
          timestamp: now,
        },
      };
      room.heatScore += 5;
      sideEvents.push(sfxEv);
      recordEvent(runtime, sfxEv);
      return { ok: true, room: sanitizeRoomForUser(room, actorId), events: sideEvents };
    }

    case 'music_control': {
      const actor = getActor();
      if (!actor) return { ok: false, error: 'Join the room first.' };
      if (!isStaff(actor.role) && actor.seatIndex === null) {
        return { ok: false, error: 'Take a seat or host role to control room music.' };
      }
      const builtIn = action.trackId ? BUILT_IN_TRACKS.find((t) => t.id === action.trackId) : undefined;
      if (action.trackId !== undefined) {
        room.music.trackId = action.trackId;
        room.music.trackTitle = builtIn?.title ?? action.trackTitle ?? 'Custom Track';
        room.music.trackArtist = builtIn?.artist ?? action.trackArtist ?? actor.name;
        room.music.durationSec = builtIn?.durationSec ?? action.durationSec ?? 210;
        room.music.offsetSec = action.offsetSec ?? 0;
        room.music.startedAt = now;
      }
      if (typeof action.offsetSec === 'number' && action.trackId === undefined) {
        room.music.offsetSec = Math.max(0, Math.min(room.music.durationSec, action.offsetSec));
        room.music.startedAt = now;
      }
      if (typeof action.isPlaying === 'boolean') {
        if (!action.isPlaying && room.music.isPlaying) {
          // Capture elapsed offset on pause
          const elapsed = (now - room.music.startedAt) / 1000;
          room.music.offsetSec = Math.min(room.music.durationSec, room.music.offsetSec + elapsed);
        }
        if (action.isPlaying) {
          room.music.startedAt = now;
        }
        room.music.isPlaying = action.isPlaying;
      }
      room.music.controllerId = actorId;
      stateChanged = true;
      break;
    }

    case 'start_pk': {
      const actor = getActor();
      if (!actor || !isDeputyOrHigher(actor.role)) return { ok: false, error: 'Owner or Deputy required to start PK Battle.' };
      const durationMs = Math.max(15, Math.min(300, action.durationSec || 60)) * 1000;
      const leftSeat = action.leftSeatIndex ?? 1;
      const rightSeat = action.rightSeatIndex ?? 2;
      room.pkBattle = {
        active: true,
        mode: action.mode,
        leftLabel: action.leftLabel?.trim() || (action.mode === 'seats' ? `Seat ${leftSeat}` : 'Neon Left'),
        rightLabel: action.rightLabel?.trim() || (action.mode === 'seats' ? `Seat ${rightSeat}` : 'Gold Right'),
        leftSeatIndex: action.mode === 'seats' ? leftSeat : null,
        rightSeatIndex: action.mode === 'seats' ? rightSeat : null,
        leftScore: 0,
        rightScore: 0,
        startedAt: now,
        endsAt: now + durationMs,
        winner: null,
      };
      pushSystemLog(room, `${actor.name} started a ${Math.round(durationMs / 1000)}s PK Battle: ${room.pkBattle.leftLabel} vs ${room.pkBattle.rightLabel}!`);
      stateChanged = true;
      break;
    }

    case 'stop_pk': {
      const actor = getActor();
      if (!actor || !isDeputyOrHigher(actor.role)) return { ok: false, error: 'Owner or Deputy required.' };
      room.pkBattle = null;
      pushSystemLog(room, `${actor.name} ended the PK Battle.`);
      stateChanged = true;
      break;
    }

    case 'vote_pk': {
      if (!room.pkBattle || !room.pkBattle.active) return { ok: false, error: 'No active PK Battle.' };
      const amt = Math.max(1, Math.min(500, action.amount || 25));
      if (action.side === 'left') room.pkBattle.leftScore += amt;
      else room.pkBattle.rightScore += amt;
      room.heatScore += Math.floor(amt / 2);
      stateChanged = true;
      break;
    }

    // --- DEMO / SIMULATION CONTROLS (for instant solo testing) ---
    case 'spawn_bot': {
      const botId = `bot_${crypto.randomBytes(3).toString('hex')}`;
      const existingNames = new Set(Object.values(room.participants).map((p) => p.name));
      const pickedName =
        action.name ||
        BOT_NAMES.find((n) => !existingNames.has(n)) ||
        `Guest${Math.floor(10 + Math.random() * 89)}`;
      const avatar = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)].id;
      const vipLevel = action.vipLevel ?? (Math.random() < 0.45 ? Math.floor(2 + Math.random() * 5) : 0);

      const bot: Participant = {
        id: botId,
        name: pickedName,
        avatarId: avatar,
        role: 'member',
        vipLevel,
        isBot: true,
        botSpeaking: false,
        joinedAt: now,
        lastSeen: now,
        mutedByStaff: false,
        isSelfMuted: false,
        seatIndex: null,
        charmScore: Math.floor(Math.random() * 120),
      };
      room.participants[botId] = bot;
      if (action.mode === 'speaker') {
        const seatIdx = findFirstOpenSeat(room, false);
        if (seatIdx !== null) {
          seatUser(room, botId, seatIdx);
          bot.botSpeaking = true;
        }
      }
      room.heatScore += 20;
      pushChat(room, {
        kind: 'join',
        senderId: botId,
        senderName: pickedName,
        senderAvatarId: avatar,
        senderRole: 'member',
        senderVipLevel: vipLevel,
        text: action.mode === 'speaker' ? 'joined the stage (Simulated)' : 'entered as listener (Simulated)',
      });
      if (vipLevel >= 3) {
        const vipEv: ServerEvent = {
          type: 'vip_entrance',
          eventId: makeId('vip'),
          seq: room.seq + 1,
          entrance: {
            id: makeId('ent'),
            userId: botId,
            userName: pickedName,
            avatarId: avatar,
            vipLevel,
            role: 'member',
            timestamp: now,
          },
        };
        sideEvents.push(vipEv);
        recordEvent(runtime, vipEv);
      }
      stateChanged = true;
      break;
    }

    case 'toggle_bot_speaking': {
      const bots = Object.values(room.participants).filter((p) => p.isBot && p.seatIndex !== null);
      const target = action.botId ? room.participants[action.botId] : bots[Math.floor(Math.random() * bots.length)];
      if (target && target.isBot) {
        target.botSpeaking = !target.botSpeaking;
        stateChanged = true;
      }
      break;
    }

    case 'simulate_vip_entrance': {
      const name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
      const avatarId = AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)].id;
      const vipLevel = 5 + Math.floor(Math.random() * 4);
      const vipEv: ServerEvent = {
        type: 'vip_entrance',
        eventId: makeId('vip'),
        seq: room.seq + 1,
        entrance: {
          id: makeId('ent'),
          userId: `sim_vip_${name}`,
          userName: name,
          avatarId,
          vipLevel,
          role: 'member',
          timestamp: now,
        },
      };
      pushChat(room, {
        kind: 'join',
        senderId: `sim_vip_${name}`,
        senderName: name,
        senderAvatarId: avatarId,
        senderRole: 'member',
        senderVipLevel: vipLevel,
        text: `arrived in a Golden VIP Phantom ✨`,
      });
      room.heatScore += 45;
      sideEvents.push(vipEv);
      recordEvent(runtime, vipEv);
      stateChanged = true;
      break;
    }

    case 'simulate_bot_chat': {
      const bots = Object.values(room.participants).filter((p) => p.isBot);
      const speaker =
        bots.length > 0
          ? bots[Math.floor(Math.random() * bots.length)]
          : {
              id: 'bot_demo',
              name: BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
              avatarId: AVATAR_PRESETS[Math.floor(Math.random() * AVATAR_PRESETS.length)].id,
              role: 'member' as RoomRole,
              vipLevel: Math.random() < 0.5 ? 4 : 0,
            };
      if (Math.random() < 0.25) {
        const sticker = PARTY_STICKERS[Math.floor(Math.random() * PARTY_STICKERS.length)];
        pushChat(room, {
          kind: 'sticker',
          senderId: speaker.id,
          senderName: speaker.name,
          senderAvatarId: speaker.avatarId,
          senderRole: speaker.role,
          senderVipLevel: speaker.vipLevel,
          text: sticker.label,
          stickerId: sticker.id,
        });
      } else {
        const actor = getActor();
        const rawLine = BOT_CHAT_LINES[Math.floor(Math.random() * BOT_CHAT_LINES.length)];
        const text = actor && Math.random() < 0.25 ? `@${actor.name} ${rawLine}` : rawLine;
        pushChat(room, {
          kind: 'text',
          senderId: speaker.id,
          senderName: speaker.name,
          senderAvatarId: speaker.avatarId,
          senderRole: speaker.role,
          senderVipLevel: speaker.vipLevel,
          text,
          mentions: extractMentions(room, text),
        });
      }
      room.heatScore += 3;
      stateChanged = true;
      break;
    }

    case 'simulate_bot_reaction': {
      const seatedBots = Object.values(room.participants).filter((p) => p.seatIndex !== null);
      if (seatedBots.length === 0) return { ok: false, error: 'Seat a bot or user first.' };
      const bot = seatedBots[Math.floor(Math.random() * seatedBots.length)];
      const kinds = ['heart', 'fire', 'clap', 'crown', 'dice', 'coin', 'rps'] as const;
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      let result: string | undefined;
      if (kind === 'dice') result = String(Math.floor(Math.random() * 6) + 1);
      else if (kind === 'coin') result = Math.random() < 0.5 ? 'Heads' : 'Tails';
      else if (kind === 'rps') result = ['Rock', 'Paper', 'Scissors'][Math.floor(Math.random() * 3)];

      const rxEv: ServerEvent = {
        type: 'reaction',
        eventId: makeId('rx'),
        seq: room.seq + 1,
        reaction: {
          id: makeId('rxi'),
          seatIndex: bot.seatIndex!,
          userId: bot.id,
          userName: bot.name,
          kind,
          result,
          timestamp: now,
        },
      };
      sideEvents.push(rxEv);
      recordEvent(runtime, rxEv);
      if (result) {
        pushSystemLog(room, `${bot.name} triggered ${kind.toUpperCase()}: ${result}!`);
        stateChanged = true;
      } else {
        room.seq += 1;
        return { ok: true, room: sanitizeRoomForUser(room, actorId), events: sideEvents };
      }
      break;
    }

    case 'clear_bots': {
      const bots = Object.values(room.participants).filter((p) => p.isBot);
      for (const b of bots) {
        clearUserFromSeats(room, b.id);
        delete room.participants[b.id];
      }
      if (bots.length > 0) {
        pushSystemLog(room, `Cleared ${bots.length} simulated participant${bots.length === 1 ? '' : 's'}.`);
        stateChanged = true;
      }
      break;
    }
  }

  if (stateChanged) {
    emitSnapshot();
  }

  return {
    ok: true,
    room: sanitizeRoomForUser(room, actorId),
    events: sideEvents,
  };
}
