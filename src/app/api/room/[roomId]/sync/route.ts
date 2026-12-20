import { NextResponse } from 'next/server';
import { getSyncPayload } from '@/lib/server/hub';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ roomId: string }> },
) {
  try {
    const { roomId } = await context.params;
    const url = new URL(req.url);
    const clientId = url.searchParams.get('clientId') || undefined;
    const sinceSeq = Number(url.searchParams.get('since') || '0') || 0;
    const sinceTs = Number(url.searchParams.get('sinceTs') || '0') || 0;

    const data = await getSyncPayload(roomId, clientId, sinceSeq, sinceTs);
    return NextResponse.json({
      ok: true,
      serverTs: Date.now(),
      ...data,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Sync failed' },
      { status: 500 },
    );
  }
}
