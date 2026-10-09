import { NextRequest, NextResponse } from 'next/server';
import { authorizePortalAdmin } from '../portal-users/_auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { decodeCursor, validatePortalPathId } from '@/lib/portal/portalQuery';

function maskPortalIp(ip: string): string {
  if (!ip || typeof ip !== 'string') return '';
  const trimmed = ip.trim();
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length > 4) {
      return parts.slice(0, parts.length - 4).join(':') + ':*:*:*:*';
    }
    return parts.slice(0, 1).join(':') + ':*';
  }
  const parts = trimmed.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
  }
  return trimmed.replace(/\.\d+(?=[^.]*$)/, '.*');
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const authRes = await authorizePortalAdmin(req);
  if (authRes instanceof NextResponse) {
    return authRes;
  }

  const role = authRes.userData?.role;
  if (role !== 'master' && role !== 'admin') {
    return NextResponse.json(
      { error: '대표 또는 관리자만 조회할 수 있습니다.', code: 'PORTAL_ACCESS_LOGS_FORBIDDEN' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const keys = Array.from(searchParams.keys());
  if (keys.some((k) => k !== 'client_id' && k !== 'cursor')) {
    return NextResponse.json(
      { error: '허용되지 않은 쿼리 파라미터가 포함되어 있습니다.', code: 'INVALID_QUERY' },
      { status: 400 }
    );
  }

  const clientIds = searchParams.getAll('client_id');
  if (clientIds.length !== 1 || !clientIds[0].trim()) {
    return NextResponse.json(
      { error: 'client_id 파라미터는 필수이며 중복될 수 없습니다.', code: 'INVALID_QUERY' },
      { status: 400 }
    );
  }
  const clientId = clientIds[0].trim();
  if (!validatePortalPathId(clientId)) {
    return NextResponse.json(
      { error: '거래처를 찾을 수 없습니다.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  const cursors = searchParams.getAll('cursor');
  if (cursors.length > 1) {
    return NextResponse.json(
      { error: 'cursor 파라미터는 중복될 수 없습니다.', code: 'INVALID_QUERY' },
      { status: 400 }
    );
  }

  const db = getAdminDb();
  const clientSnap = await db
    .collection('Companies')
    .doc(authRes.company_code)
    .collection('Clients')
    .doc(clientId)
    .get();

  if (!clientSnap.exists) {
    return NextResponse.json(
      { error: '거래처를 찾을 수 없습니다.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }
  const clientData = clientSnap.data() as { company_code?: string; is_deleted?: boolean; status?: string } | undefined;
  if (
    !clientData ||
    clientData.is_deleted === true ||
    clientData.status === 'DELETED' ||
    (clientData.company_code && clientData.company_code !== authRes.company_code)
  ) {
    return NextResponse.json(
      { error: '거래처를 찾을 수 없습니다.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  const logsCol = db
    .collection('Companies')
    .doc(authRes.company_code)
    .collection('PortalAccessLogs');

  let startAfterDoc: any = undefined;
  const cursor = cursors[0]?.trim();
  if (cursor) {
    let cursorDocId = cursor;
    try {
      const payload = decodeCursor(cursor);
      cursorDocId = payload.id;
    } catch {
      if (!validatePortalPathId(cursor)) {
        return NextResponse.json(
          { error: '유효하지 않은 커서입니다.', code: 'INVALID_CURSOR' },
          { status: 400 }
        );
      }
      cursorDocId = cursor;
    }

    const cursorDoc = await logsCol.doc(cursorDocId).get();
    if (!cursorDoc.exists || cursorDoc.data()?.client_id !== clientId) {
      return NextResponse.json(
        { error: '유효하지 않은 커서입니다.', code: 'INVALID_CURSOR' },
        { status: 400 }
      );
    }
    startAfterDoc = cursorDoc;
  }

  let logsQuery = logsCol
    .where('client_id', '==', clientId)
    .orderBy('at', 'desc')
    .limit(50);

  if (startAfterDoc) {
    logsQuery = logsQuery.startAfter(startAfterDoc);
  }

  const snap = await logsQuery.get();
  const logs = snap.docs.map((doc: any) => {
    const d = doc.data();
    return {
      id: doc.id,
      ...d,
      ip: maskPortalIp(d.ip || ''),
    };
  });

  return NextResponse.json(
    {
      logs,
      next_cursor: snap.docs.length === 50 ? snap.docs[snap.docs.length - 1].id : null,
    },
    { status: 200 }
  );
}
