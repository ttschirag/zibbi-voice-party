import { NextResponse } from 'next/server';
import { listActiveRooms } from '@/lib/server/hub';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    rooms: listActiveRooms(),
  });
}
