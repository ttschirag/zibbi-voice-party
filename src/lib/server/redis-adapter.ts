import type { RoomSnapshot } from '../types';

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';

export function hasRedisConfig(): boolean {
  return Boolean(REDIS_URL && REDIS_TOKEN);
}

async function redisCommand<T = unknown>(args: (string | number)[]): Promise<T | null> {
  if (!hasRedisConfig()) return null;
  try {
    const res = await fetch(REDIS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${REDIS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: T };
    return json.result ?? null;
  } catch {
    return null;
  }
}

export async function loadRoomFromRedis(roomId: string): Promise<RoomSnapshot | null> {
  if (!hasRedisConfig()) return null;
  const raw = await redisCommand<string>(['GET', `zibbi:room:${roomId}`]);
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as RoomSnapshot;
  } catch {
    return null;
  }
}

export async function saveRoomToRedis(room: RoomSnapshot): Promise<void> {
  if (!hasRedisConfig()) return;
  await redisCommand(['SET', `zibbi:room:${room.roomId}`, JSON.stringify(room), 'EX', 86400]);
}
