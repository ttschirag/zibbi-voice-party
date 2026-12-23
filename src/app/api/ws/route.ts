import { upgradeWebSocket, type WebSocketData } from '@vercel/functions';
import { DEFAULT_ROOM_ID, formatRoomId } from '@/lib/constants';
import {
  dispatchRoomAction,
  ensureRoom,
  registerSocket,
  relaySignal,
  touchSocketParticipant,
  unregisterSocket,
} from '@/lib/server/hub';
import { makeId, sanitizeRoomForUser } from '@/lib/server/room-engine';
import type { RoomActionPayload, WebRTCSignalPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

type IncomingWsMessage =
  | { kind: 'action'; requestId?: string; payload: RoomActionPayload }
  | { kind: 'signal'; roomId: string; signal: WebRTCSignalPayload }
  | { kind: 'ping' }
  | { kind: 'sync' };

export async function GET(req: Request) {
  const url = new URL(req.url);
  const roomId = formatRoomId(url.searchParams.get('roomId') || DEFAULT_ROOM_ID) || DEFAULT_ROOM_ID;
  const clientId = (url.searchParams.get('clientId') || makeId('cli')).slice(0, 64);

  return upgradeWebSocket(
    async (ws) => {
      registerSocket(roomId, clientId, ws);

      // Send authoritative snapshot immediately on connect
      try {
        const rt = await ensureRoom(roomId);
        ws.send(
          JSON.stringify({
            type: 'snapshot',
            eventId: makeId('snap'),
            seq: rt.state.seq,
            room: sanitizeRoomForUser(rt.state, clientId),
          }),
        );
      } catch {
        // Ignore initial send error
      }

      ws.on('message', async (raw: WebSocketData) => {
        try {
          const text = typeof raw === 'string' ? raw : raw.toString('utf8');
          const msg = JSON.parse(text) as IncomingWsMessage;

          if (msg.kind === 'ping') {
            await touchSocketParticipant(roomId, clientId);
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
            return;
          }

          if (msg.kind === 'sync') {
            await touchSocketParticipant(roomId, clientId);
            const rt = await ensureRoom(roomId);
            ws.send(
              JSON.stringify({
                type: 'snapshot',
                eventId: makeId('snap'),
                seq: rt.state.seq,
                room: sanitizeRoomForUser(rt.state, clientId),
              }),
            );
            return;
          }

          if (msg.kind === 'signal' && msg.signal) {
            await relaySignal(roomId, { ...msg.signal, fromId: clientId });
            return;
          }

          if (msg.kind === 'action' && msg.payload) {
            const res = await dispatchRoomAction({
              ...msg.payload,
              roomId,
              actorId: clientId,
            });
            if (msg.requestId) {
              ws.send(
                JSON.stringify({
                  type: 'action_ack',
                  eventId: makeId('ack'),
                  requestId: msg.requestId,
                  result: res,
                }),
              );
              return;
            }
            if (!res.ok) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  eventId: makeId('err'),
                  code: res.code,
                  message: res.error || 'Action failed',
                }),
              );
            } else if (msg.payload.action.type === 'heartbeat' && res.room) {
              ws.send(
                JSON.stringify({
                  type: 'snapshot',
                  eventId: makeId('hb'),
                  seq: res.room.seq,
                  room: res.room,
                }),
              );
            }
          }
        } catch {
          // Malformed message ignored safely
        }
      });

      ws.on('close', () => {
        unregisterSocket(roomId, clientId, ws);
      });

      ws.on('error', () => {
        unregisterSocket(roomId, clientId, ws);
      });
    },
    { maxPayload: 256 * 1024 },
  );
}
