import { NextResponse } from 'next/server';
import { relaySignal } from '@/lib/server/hub';
import type { WebRTCSignalPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ roomId: string }> },
) {
  try {
    const { roomId } = await context.params;
    const body = (await req.json()) as { signal?: WebRTCSignalPayload };
    if (!body?.signal?.fromId || !body?.signal?.toId || !body?.signal?.kind) {
      return NextResponse.json({ ok: false, error: 'Invalid signal payload.' }, { status: 400 });
    }
    await relaySignal(roomId, body.signal);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Signal failed' },
      { status: 500 },
    );
  }
}
