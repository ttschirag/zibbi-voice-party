import type { WebSocket } from 'ws';
import { DEFAULT_ROOM_ID, formatRoomId } from '../constants';
import type { RoomActionPayload, RoomActionResult, RoomSnapshot, ServerEvent, WebRTCSignalPayload } from '../types';
import { loadRoomFromRedis, saveRoomToRedis } from './redis-adapter';
import {
  applyRoomAction,
  checkTimersAndPresence,
  createInitialRoom,
  makeId,
  sanitizeRoomForUser,
  type RoomRuntime,
} from './room-engine';

interface SocketEntry {
  ws: WebSocket;
  roomId: string;
  clientId: string;
}

interface GlobalHub {
  rooms: Map<string, RoomRuntime>;
  socketsByRoom: Map<string, Map<string, SocketEntry>>;
}

declare global {
  var __zibbiHub: GlobalHub | undefined;
}

function getHub(): GlobalHub {
  if (!globalThis.__zibbiHub) {
    const hub: GlobalHub = {
      rooms: new Map(),
      socketsByRoom: new Map(),
    };
    // Seed default lobby so the app feels alive on first load
    hub.rooms.set(DEFAULT_ROOM_ID, createInitialRoom(DEFAULT_ROOM_ID));
    globalThis.__zibbiHub = hub;
  }
  return globalThis.__zibbiHub;
}

export async function ensureRoom(rawRoomId: string): Promise<RoomRuntime> {
  const roomId = formatRoomId(rawRoomId) || DEFAULT_ROOM_ID;
  const hub = getHub();
  let rt = hub.rooms.get(roomId);
  if (!rt) {
    const saved = await loadRoomFromRedis(roomId);
    if (saved) {
      rt = {
        state: saved,
        events: [],
        sfxCooldowns: new Map(),
        chatCooldowns: new Map(),
        lastActiveAt: Date.now(),
      };
    } else {
      rt = createInitialRoom(roomId);
    }
    hub.rooms.set(roomId, rt);
  }
  return rt;
}

export function isSocketConnected(roomId: string, clientId: string): boolean {
  const hub = getHub();
  const id = formatRoomId(roomId) || DEFAULT_ROOM_ID;
  const entry = hub.socketsByRoom.get(id)?.get(clientId);
  return Boolean(entry && entry.ws.readyState === 1);
}

export async function touchSocketParticipant(roomId: string, clientId: string): Promise<void> {
  const id = formatRoomId(roomId) || DEFAULT_ROOM_ID;
  const rt = await ensureRoom(id);
  const p = rt.state.participants[clientId];
  if (p) {
    p.lastSeen = Date.now();
  }
}

export function listActiveRooms(): Array<{
  roomId: string;
  title: string;
  onlineCount: number;
  seatedCount: number;
  layout: number;
  themeId: string;
  heatScore: number;
  hasPasscode: boolean;
}> {
  const hub = getHub();
  const list: Array<{
    roomId: string;
    title: string;
    onlineCount: number;
    seatedCount: number;
    layout: number;
    themeId: string;
    heatScore: number;
    hasPasscode: boolean;
  }> = [];

  for (const rt of hub.rooms.values()) {
    checkTimersAndPresence(rt, (uid) => isSocketConnected(rt.state.roomId, uid));
    const participants = Object.values(rt.state.participants);
    list.push({
      roomId: rt.state.roomId,
      title: rt.state.title,
      onlineCount: participants.length,
      seatedCount: rt.state.seats.filter((s) => Boolean(s.occupantId)).length,
      layout: rt.state.layout,
      themeId: rt.state.themeId,
      heatScore: rt.state.heatScore,
      hasPasscode: Boolean(rt.state.passcode),
    });
  }
  return list.sort((a, b) => b.onlineCount - a.onlineCount || b.heatScore - a.heatScore).slice(0, 12);
}

export function registerSocket(roomId: string, clientId: string, ws: WebSocket): void {
  const hub = getHub();
  const id = formatRoomId(roomId) || DEFAULT_ROOM_ID;
  let roomSockets = hub.socketsByRoom.get(id);
  if (!roomSockets) {
    roomSockets = new Map();
    hub.socketsByRoom.set(id, roomSockets);
  }
  roomSockets.set(clientId, { ws, roomId: id, clientId });
}

export function unregisterSocket(roomId: string, clientId: string, ws?: WebSocket): void {
  const hub = getHub();
  const id = formatRoomId(roomId) || DEFAULT_ROOM_ID;
  const roomSockets = hub.socketsByRoom.get(id);
  if (!roomSockets) return;
  const existing = roomSockets.get(clientId);
  if (!ws || existing?.ws === ws) {
    roomSockets.delete(clientId);
  }
  if (roomSockets.size === 0) {
    hub.socketsByRoom.delete(id);
  }
}

export function broadcastToRoom(roomId: string, event: ServerEvent, targetId?: string, excludeId?: string): void {
  const hub = getHub();
  const id = formatRoomId(roomId) || DEFAULT_ROOM_ID;
  const roomSockets = hub.socketsByRoom.get(id);
  if (!roomSockets) return;

  for (const [cid, entry] of roomSockets.entries()) {
    if (targetId && cid !== targetId) continue;
    if (excludeId && cid === excludeId) continue;
    if (entry.ws.readyState !== 1) continue;
    try {
      let payloadEvent = event;
      // Customize snapshot visibility per viewer (passcode masking for non-owners)
      if (event.type === 'snapshot') {
        const rt = hub.rooms.get(id);
        if (rt) {
          payloadEvent = {
            ...event,
            room: sanitizeRoomForUser(rt.state, cid),
          };
        }
      }
      entry.ws.send(JSON.stringify(payloadEvent));
    } catch {
      // Socket closed mid-send
    }
  }
}

export async function dispatchRoomAction(payload: RoomActionPayload): Promise<RoomActionResult> {
  const roomId = formatRoomId(payload.roomId) || DEFAULT_ROOM_ID;
  const rt = await ensureRoom(roomId);
  const result = applyRoomAction(
    rt,
    { ...payload, roomId },
    { isUserConnected: (uid) => isSocketConnected(roomId, uid) },
  );

  if (result.ok) {
    // Persist optionally to Upstash Redis (non-blocking)
    void saveRoomToRedis(rt.state);

    if (result.events && result.events.length > 0) {
      for (const ev of result.events) {
        if (ev.type === 'kicked' || ev.type === 'banned' || ev.type === 'invited_to_seat') {
          broadcastToRoom(roomId, ev, ev.targetId);
        } else {
          broadcastToRoom(roomId, ev);
        }
      }
    }
  }
  return result;
}

export async function relaySignal(roomId: string, signal: WebRTCSignalPayload): Promise<void> {
  const id = formatRoomId(roomId) || DEFAULT_ROOM_ID;
  const rt = await ensureRoom(id);
  const ev: ServerEvent = {
    type: 'signal',
    eventId: signal.signalId || makeId('sig'),
    roomId: id,
    signal,
  };
  rt.events.push({ seq: rt.state.seq, targetId: signal.toId, event: ev, ts: Date.now() });
  if (rt.events.length > 180) {
    rt.events = rt.events.slice(-180);
  }
  broadcastToRoom(id, ev, signal.toId);
}

export async function getSyncPayload(
  rawRoomId: string,
  clientId?: string,
  sinceSeq = 0,
  sinceTs = 0,
): Promise<{ room: RoomSnapshot; events: ServerEvent[] }> {
  const rt = await ensureRoom(rawRoomId);
  const changed = checkTimersAndPresence(rt, (uid) => isSocketConnected(rt.state.roomId, uid));
  if (changed) {
    broadcastToRoom(rt.state.roomId, {
      type: 'snapshot',
      eventId: makeId('snap'),
      seq: rt.state.seq,
      room: sanitizeRoomForUser(rt.state),
    });
  }
  if (clientId && rt.state.participants[clientId]) {
    rt.state.participants[clientId].lastSeen = Date.now();
  }

  const events = rt.events
    .filter((entry) => {
      if (entry.targetId && entry.targetId !== clientId) return false;
      if (entry.event.type === 'snapshot') return false; // returned directly in `room`
      if (entry.event.type === 'signal') return entry.ts > sinceTs;
      return entry.seq > sinceSeq || entry.ts > sinceTs;
    })
    .map((entry) => entry.event);

  return {
    room: sanitizeRoomForUser(rt.state, clientId),
    events,
  };
}
