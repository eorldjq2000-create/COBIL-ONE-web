import type { ShipmentAsnRow } from '@/components/sales/frames/shipmentAsnRows.logic';

export interface PlanLine {
  line_no: number;
  item_id: string;
  partner_sku: string;
  qty: number;
  lots: { lot_number: string; qty: number }[];
}

export interface PlanView {
  lines: PlanLine[];
  missing: string[];
  can_generate: boolean;
  plan_hash: string;
  shipment_id: string;
  partner_id: string;
}

export interface AsnOutcome {
  status: string;
  attempts: number;
  errorCode: string | null;
  mock: boolean;
}

export interface AsnState {
  phase: 'LOADING' | 'READY' | 'BLOCKED' | 'ERROR' | 'WORKING' | 'SENT' | 'SEND_FAILED';
  plan: PlanView | null;
  docId: string | null;
  exported: boolean;
  errorCode: string | null;
  stale: boolean;
  outcome: AsnOutcome | null;
}

export type AsnAction =
  | { type: 'PREVIEW_START' }
  | { type: 'PREVIEW_OK'; plan: PlanView }
  | { type: 'PREVIEW_ERR'; code: string }
  | { type: 'WORK_START' }
  | { type: 'GENERATED'; docId: string }
  | { type: 'SEND_RESULT'; outcome: { status: string; attempts: number; errorCode?: string | null; error_code?: string | null; mock?: boolean } }
  | { type: 'WORK_ERR'; code: string }
  | { type: 'STALE' }
  | { type: 'PORTAL_EXPORTED' }
  | { type: 'PORTAL_DONE' };

export function missingInfo(code: string, t: (k: string) => string): { message: string; hint: string } {
  switch (code) {
    case 'TRACKING_MISSING':
      return { message: t('송장번호가 없습니다'), hint: t('출하 상세에서 송장을 등록하세요') };
    case 'CARRIER_MISSING':
      return { message: t('출하에 운송사 코드가 없습니다'), hint: t('송장 등록 때 운송사를 선택하세요') };
    case 'CARRIER_UNMAPPED':
      return { message: t('이 운송사의 거래처 코드가 없습니다'), hint: t('EDI 거래처의 운송사 코드표에 추가하세요(관리자)') };
    case 'SHIP_DATE_MISSING':
      return { message: t('선적일이 없습니다'), hint: t('출하 내용을 확인하세요') };
    case 'ITEM_UNMAPPED':
      return { message: t('거래처 품번이 연결되지 않은 품목이 있습니다'), hint: t('대응표에 추가하세요(관리자)') };
    case 'QTY_INVALID':
      return { message: t('수량이 0 이거나 정수가 아닙니다'), hint: t('출하 내용을 확인하세요') };
    case 'LOT_MISSING':
    case 'LOT_QTY_MISMATCH':
      return { message: t('이 거래처는 LOT 이 필요합니다'), hint: t('출하 때 LOT 를 지정하세요') };
    case 'ID_TOO_LONG':
    case 'INVALID_CHAR':
      return { message: t('EDI 에 쓸 수 없는 문자 또는 길이입니다'), hint: t('품명이나 거래처 ID 를 수정하세요') };
    case 'NO_LINES':
      return { message: t('출하 품목이 없습니다'), hint: t('출하 내용을 확인하세요') };
    case 'CONTROL_MISMATCH':
      return { message: t('전송 문서 검사에 실패했습니다'), hint: t('코빌 담당자에게 문의하세요') };
    default:
      return { message: `${t('확인이 필요한 항목이 있습니다')} (${code})`, hint: '' };
  }
}

export function previewErrorText(code: string, t: (k: string) => string): string {
  switch (code) {
    case 'SHIPMENT_NOT_FOUND': return t('출하를 찾을 수 없습니다');
    case 'SHIPMENT_NOT_SHIPPED': return t('출하가 끝난 건만 보낼 수 있습니다');
    case 'PARTNER_NOT_FOUND': return t('EDI 거래처 설정이 없습니다');
    case 'PARTNER_PAUSED': return t('거래처 EDI 가 일시 중지 상태입니다');
    case 'EDI_PARTNER_NOT_LIVE': return t('거래처 EDI 가 구축 중인 상태입니다');
    case 'EDI_FORBIDDEN': return t('권한이 없습니다');
    case 'ASN_ALREADY_SENT': return t('이미 보낸 출하입니다');
    case 'ASN_BLOCKED': return t('막힌 이유가 있어 만들 수 없습니다');
    case 'NETWORK_ERROR': return t('네트워크 오류입니다. 잠시 뒤 다시 시도하세요');
    default: return `${t('오류가 발생했습니다')} (${code})`;
  }
}

export function lotText(lots: { lot_number: string; qty: number }[] | undefined | null): string {
  if (!Array.isArray(lots) || lots.length === 0) return '—';
  return lots.map((l) => `${l.lot_number}(${l.qty})`).join(' ');
}

export function idemKeyFor(
  cache: { shipmentId: string; planHash: string; key: string } | null,
  shipmentId: string,
  planHash: string,
  uuid: () => string
): { key: string; cache: { shipmentId: string; planHash: string; key: string } } {
  if (cache && cache.shipmentId === shipmentId && cache.planHash === planHash) {
    return { key: cache.key, cache };
  }
  const raw = uuid();
  const key = `asn-${raw}`;
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(key)) {
    throw new Error('INVALID_IDEMPOTENCY_KEY');
  }
  return { key, cache: { shipmentId, planHash, key } };
}

export function initialAsnState(row: ShipmentAsnRow | null): AsnState {
  const docId = row && (row.asn.kind === 'SEND' || row.asn.kind === 'RESUME_PORTAL') ? row.asn.docId : null;
  return {
    phase: 'LOADING',
    plan: null,
    docId: docId || null,
    exported: Boolean(row && row.asn.kind === 'RESUME_PORTAL'),
    errorCode: null,
    stale: false,
    outcome: null,
  };
}

export function asnReducer(state: AsnState, action: AsnAction): AsnState {
  switch (action.type) {
    case 'PREVIEW_START':
      return { ...state, phase: 'LOADING', errorCode: null };
    case 'PREVIEW_OK': {
      const ready = action.plan.can_generate && action.plan.missing.length === 0 && action.plan.lines.length > 0;
      return { ...state, plan: action.plan, phase: ready ? 'READY' : 'BLOCKED', errorCode: null };
    }
    case 'PREVIEW_ERR':
      return { ...state, phase: 'ERROR', errorCode: action.code };
    case 'WORK_START':
      return state.phase === 'READY' ? { ...state, phase: 'WORKING' } : state;
    case 'GENERATED':
      return { ...state, docId: action.docId };
    case 'SEND_RESULT': {
      const outcome: AsnOutcome = {
        status: action.outcome.status,
        attempts: action.outcome.attempts,
        errorCode: action.outcome.errorCode ?? action.outcome.error_code ?? null,
        mock: Boolean(action.outcome.mock),
      };
      return { ...state, phase: action.outcome.status === 'SENT' ? 'SENT' : 'SEND_FAILED', outcome };
    }
    case 'WORK_ERR':
      return action.code === 'ASN_ALREADY_SENT'
        ? { ...state, phase: 'ERROR', errorCode: action.code }
        : { ...state, phase: 'READY', errorCode: action.code };
    case 'STALE':
      return { ...state, stale: true };
    case 'PORTAL_EXPORTED':
      return { ...state, exported: true, phase: 'READY' };
    case 'PORTAL_DONE':
      return { ...state, phase: 'SENT' };
    default:
      return state;
  }
}

export function buttonsFor(transport: string, state: AsnState, canShip: boolean) {
  const isReady = state.phase === 'READY';
  const isSftpOrVan = transport === 'SFTP' || transport === 'VAN';
  const isPortal = transport === 'PORTAL';
  return {
    send: { visible: isSftpOrVan, enabled: canShip && isReady },
    portal: { visible: isPortal, enabled: canShip && isReady },
    done: { visible: isPortal && state.exported, enabled: canShip && isReady },
    recheck: { visible: true, enabled: ['READY', 'BLOCKED', 'ERROR', 'SEND_FAILED'].includes(state.phase) },
  };
}

export function transportText(transport: string, status: string, t: (k: string) => string): string {
  const name = transport || '';
  if (status === 'TEST') return `${name} · ${t('시험')}`;
  if (status === 'LIVE') return `${name} · ${t('운영')}`;
  return name;
}
