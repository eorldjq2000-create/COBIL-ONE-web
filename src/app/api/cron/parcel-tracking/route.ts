import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { runParcelCron } from '@/services/logistics/parcelCron/runner';

export const maxDuration = 60;

async function handleParcelCron(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const result = await runParcelCron(db, Date.now());
    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return handleParcelCron(req);
}

export async function POST(req: Request) {
  return handleParcelCron(req);
}
