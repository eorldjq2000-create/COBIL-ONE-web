export const FEE_STATES = ['UNBILLED', 'BILLED', 'PAID'] as const;
export type FeeState = (typeof FEE_STATES)[number];

const FEE_STATE_SET = new Set<string>(FEE_STATES);

export function isFeeState(v: unknown): v is FeeState {
  return typeof v === 'string' && FEE_STATE_SET.has(v);
}

export type FeeTransitionKind = 'NOOP' | 'FORWARD' | 'ROLLBACK';
export type FeeTransitionError = 'INVALID_FEE_TRANSITION' | 'PARTNER_LIVE';

export function checkFeeTransition(
  from: FeeState,
  to: FeeState,
  partnerStatus: string
):
  | { ok: true; kind: FeeTransitionKind; code?: never }
  | { ok: false; code: FeeTransitionError; kind?: never } {
  if (from === to) {
    return { ok: true, kind: 'NOOP' };
  }

  if (from === 'UNBILLED' && to === 'BILLED') {
    return { ok: true, kind: 'FORWARD' };
  }
  if (from === 'BILLED' && to === 'PAID') {
    return { ok: true, kind: 'FORWARD' };
  }

  if (from === 'BILLED' && to === 'UNBILLED') {
    return { ok: true, kind: 'ROLLBACK' };
  }

  if (from === 'PAID' && to === 'BILLED') {
    if (partnerStatus === 'LIVE') {
      return { ok: false, code: 'PARTNER_LIVE' };
    }
    return { ok: true, kind: 'ROLLBACK' };
  }

  return { ok: false, code: 'INVALID_FEE_TRANSITION' };
}

export function companyCodeOf(ref: any): string | null {
  if (!ref || !ref.parent) return null;
  if (ref.parent.id !== 'EdiPartners') return null;
  const companyDoc = ref.parent.parent;
  if (!companyDoc || !companyDoc.parent) return null;
  if (companyDoc.parent.id !== 'Companies') return null;
  return typeof companyDoc.id === 'string' && companyDoc.id.length > 0 ? companyDoc.id : null;
}

export interface SetupFeeRow {
  company_code: string;
  company_name: string;
  partner_id: string;
  client_name: string;
  transport: string;
  status: string;
  setup_fee: {
    state: FeeState;
    note: string;
    changed_at: number | null;
    changed_by: string;
  };
}

export function toSetupFeeRow(
  companyCode: string,
  companyName: string,
  partnerId: string,
  data: any
): SetupFeeRow | null {
  if (!data || typeof data !== 'object') return null;
  const sf = data.setup_fee;
  if (!sf || typeof sf !== 'object' || !isFeeState(sf.state)) {
    return null;
  }

  return {
    company_code: typeof companyCode === 'string' ? companyCode : '',
    company_name: typeof companyName === 'string' ? companyName : '',
    partner_id: typeof partnerId === 'string' ? partnerId : '',
    client_name: typeof data.client_name === 'string' ? data.client_name : '',
    transport: typeof data.transport === 'string' ? data.transport : '',
    status: typeof data.status === 'string' ? data.status : '',
    setup_fee: {
      state: sf.state,
      note: typeof sf.note === 'string' ? sf.note : '',
      changed_at: typeof sf.changed_at === 'number' && Number.isFinite(sf.changed_at) ? sf.changed_at : null,
      changed_by: typeof sf.changed_by === 'string' ? sf.changed_by : '',
    },
  };
}
