import { NextResponse } from 'next/server';
import { dispatchRoomAction } from '@/lib/server/hub';
import type { RoomActionPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ roomId: string }> },
) {
  try {
    const { roomId } = await context.params;
    const body = (await req.json()) as Omit<RoomActionPayload, 'roomId'>;
    if (!body?.actorId || !body?.action?.type) {
      return NextResponse.json({ ok: false, error: 'Invalid action payload.' }, { status: 400 });
    }
    const result = await dispatchRoomAction({ ...body, roomId });
    const status = result.ok ? 200 : result.code === 'PASSCODE_REQUIRED' || result.code === 'ROOM_BANNED' ? 403 : 400;
    return NextResponse.json(result, { status });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Server error' },
      { status: 500 },
    );
  }
}
