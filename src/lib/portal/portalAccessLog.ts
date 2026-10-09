import { NextRequest } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';

export interface PortalAccessLogPayload {
  portal_uid: string;
  client_id: string;
  action: string;
  ref_id?: string;
  flags?: string[];
}

export async function writePortalAccessLog(
  db: FirebaseFirestore.Firestore,
  company_code: string,
  payload: PortalAccessLogPayload,
  req?: NextRequest
): Promise<FirebaseFirestore.DocumentReference> {
  const ip = req
    ? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || ''
    : '';
  const rawUa = req?.headers.get('user-agent') || '';
  const ua = rawUa.slice(0, 120);
  const countryHeader = req?.headers.get('x-vercel-ip-country');

  const logData: Record<string, unknown> = {
    portal_uid: payload.portal_uid,
    client_id: payload.client_id,
    action: payload.action,
    ip,
    ua,
    at: FieldValue.serverTimestamp(),
  };

  if (payload.ref_id !== undefined) {
    logData.ref_id = payload.ref_id;
  }
  if (payload.flags !== undefined) {
    logData.flags = payload.flags;
  }
  if (countryHeader) {
    logData.country = countryHeader;
  }

  const logsCol = db
    .collection('Companies')
    .doc(company_code)
    .collection('PortalAccessLogs');

  return await logsCol.add(logData);
}
