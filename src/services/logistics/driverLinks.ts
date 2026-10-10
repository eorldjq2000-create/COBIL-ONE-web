import { generateDriverLinkToken, hashDriverToken } from '@/lib/dispatch/driverLinkToken';
import { linkExpiresAt } from '@/lib/dispatch/driverLinkExpiry';
import {
  buildDriverLinkDoc,
  buildRevokeLinkFields,
  type DriverLinkRevokeReason,
} from '@/lib/dispatch/driverLinkDoc';
import { err } from './dispatchSheets';

export interface CreateDriverLinkInTxInput {
  cc: string;
  sheetId: string;
  date: string;
  driverName: string;
  driverPhone: string;
  uid: string;
  nowMs: number;
}

export interface DriverLinkRefAndData {
  ref: any;
  data: Record<string, any>;
}

export interface RevokeDriverLinkInTxOpts {
  reason: DriverLinkRevokeReason;
  uid: string;
  nowMs: number;
}

/**
 * 트랜잭션 내에서 새 기사 링크 문서 생성 (쓰기 전용)
 * - 반환 token 은 호출부가 문자/복사 응답에만 사용하며 어디에도 영구 저장하지 않음
 */
export function createDriverLinkInTx(
  tx: any,
  db: any,
  input: CreateDriverLinkInTxInput
): { linkId: string; token: string } {
  const { linkId, token } = generateDriverLinkToken();
  const tokenHash = hashDriverToken(token);
  const expiresAt = linkExpiresAt(input.date);

  const doc = buildDriverLinkDoc({
    linkId,
    cc: input.cc,
    sheetId: input.sheetId,
    driverName: input.driverName,
    driverPhone: input.driverPhone,
    tokenHash,
    expiresAt,
    uid: input.uid,
    nowMs: input.nowMs,
  });

  const ref = db.collection('DriverLinks').doc(linkId);
  tx.create(ref, doc);

  return { linkId, token };
}

/**
 * 트랜잭션 내에서 기사 링크 문서 조회 (읽기 전용)
 */
export async function readDriverLinkInTx(
  tx: any,
  db: any,
  linkId: string
): Promise<DriverLinkRefAndData> {
  const ref = db.collection('DriverLinks').doc(linkId);
  const snap = await tx.get(ref);
  if (!snap.exists) {
    throw err('기사 링크를 찾을 수 없습니다.', 500, 'LINK_MISSING');
  }
  return { ref, data: snap.data() };
}

/**
 * 트랜잭션 내에서 기사 링크 회수 필드 갱신 (쓰기 전용)
 * 이미 REVOKED 상태여도 동일 필드로 멱등하게 갱신 (pre_epoch + 1)
 */
export function revokeDriverLinkInTx(
  tx: any,
  link: DriverLinkRefAndData,
  opts: RevokeDriverLinkInTxOpts
): void {
  const fields = buildRevokeLinkFields({
    reason: opts.reason,
    uid: opts.uid,
    nowMs: opts.nowMs,
    preEpoch: link.data.pre_epoch,
  });
  tx.update(link.ref, fields);
}
