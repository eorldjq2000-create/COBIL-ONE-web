import { FieldValue } from 'firebase-admin/firestore';
import { kstEndOfDayAfter } from '@/lib/kst';
import { TokenLot, TokenError, TokenAllocation, planRestore } from '@/lib/tokens/tokenPolicy';

export interface RestoreState {
  companyRef: any;
  companyData: Record<string, any>;
  migrated: boolean;
  ledgerId: string | null;
  ledgerRef: any | null;
  originalLedger: Record<string, any> | null;
  lotsById: Map<string, TokenLot>;
  activeLots: TokenLot[];
}

export interface RestoreTokensRequest {
  amount?: number;
  description: string;
  uid?: string | null;
  finalStatus?: 'FAILED' | 'REFUNDED';
}

export async function readRestoreState(t: any, db: any, cc: string, ledgerId: string | null): Promise<RestoreState> {
  const companyRef = db.collection('Companies').doc(cc);
  const ledgerRef = ledgerId ? companyRef.collection('CoinTransactions').doc(ledgerId) : null;
  const lotsQuery = companyRef.collection('TokenLots').where('status', '==', 'ACTIVE');

  const [companySnap, ledgerSnap, activeLotsSnap] = await Promise.all([
    t.get(companyRef),
    ledgerRef ? t.get(ledgerRef) : Promise.resolve(null),
    t.get(lotsQuery),
  ]);

  if (!companySnap.exists) throw new TokenError('COMPANY_NOT_FOUND', 'Company not found');
  const companyData = companySnap.data() || {};
  const migrated = Boolean(companyData.token_lots_migrated_at);
  const originalLedger = ledgerSnap && ledgerSnap.exists ? ledgerSnap.data() : null;

  const lotsById = new Map<string, TokenLot>();
  const activeLots: TokenLot[] = [];
  for (const doc of activeLotsSnap.docs) {
    const lot = { id: doc.id, ...doc.data() } as TokenLot;
    lotsById.set(doc.id, lot);
    activeLots.push(lot);
  }

  const missingLotIds = (originalLedger?.allocations || [])
    .map((a: TokenAllocation) => a.lot_id)
    .filter((id: string) => !lotsById.has(id));

  if (missingLotIds.length > 0) {
    const missingSnaps = await Promise.all(
      missingLotIds.map((id: string) => t.get(companyRef.collection('TokenLots').doc(id)))
    );
    for (const snap of missingSnaps) {
      if (snap.exists) lotsById.set(snap.id, { id: snap.id, ...snap.data() } as TokenLot);
    }
  }

  return { companyRef, companyData, migrated, ledgerId, ledgerRef, originalLedger, lotsById, activeLots };
}

export function writeRestore(t: any, db: any, rs: RestoreState, req: RestoreTokensRequest): { restored: number; ledgerId: string } {
  if (rs.originalLedger && (rs.originalLedger.status === 'FAILED' || rs.originalLedger.status === 'REFUNDED')) {
    return { restored: 0, ledgerId: '' };
  }

  const restoreAmount = rs.originalLedger ? Math.abs(rs.originalLedger.amount) : (req.amount || 0);
  if (rs.ledgerRef && rs.originalLedger) {
    t.update(rs.ledgerRef, { status: req.finalStatus || 'FAILED' });
  }

  const refundRef = rs.companyRef.collection('CoinTransactions').doc();

  if (!rs.migrated) {
    const currentBalance = typeof rs.companyData.ai_token_balance === 'number' ? rs.companyData.ai_token_balance : 10000;
    const balanceAfter = currentBalance + restoreAmount;
    t.update(rs.companyRef, { ai_token_balance: balanceAfter });
    const ledgerData: Record<string, any> = {
      type: 'REFUND',
      amount: restoreAmount,
      status: 'COMPLETED',
      description: req.description,
      uid: req.uid ?? null,
      allocations: [],
      balance_after: balanceAfter,
      legacy: true,
      created_at: FieldValue.serverTimestamp(),
    };
    if (rs.ledgerId) ledgerData.restores = rs.ledgerId;
    t.set(refundRef, ledgerData);
    return { restored: restoreAmount, ledgerId: refundRef.id };
  }

  const allocations: TokenAllocation[] = rs.originalLedger?.allocations || [];
  const now = new Date();
  const plan = allocations.length === 0 ? { lotUpdates: [], fallbackBonusAmount: restoreAmount } : planRestore(allocations, rs.lotsById, now);

  const updatedLotsMap = new Map<string, number>();
  for (const update of plan.lotUpdates) {
    const lotRef = rs.companyRef.collection('TokenLots').doc(update.lot_id);
    t.update(lotRef, { remaining: update.remaining, status: update.status });
    updatedLotsMap.set(update.lot_id, update.remaining);
  }

  const restoreLotId = `RESTORE_${rs.ledgerId || refundRef.id}`;
  if (plan.fallbackBonusAmount > 0) {
    const restoreLotRef = rs.companyRef.collection('TokenLots').doc(restoreLotId);
    t.set(restoreLotRef, {
      kind: 'BONUS',
      source: 'RESTORE',
      granted: plan.fallbackBonusAmount,
      remaining: plan.fallbackBonusAmount,
      paid_won: null,
      unit_price_won: null,
      purchased_at: now,
      expires_at: kstEndOfDayAfter(now, { months: 12 }),
      payment_id: null,
      status: 'ACTIVE',
      notice_sent_at: null,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });
  }

  let balanceAfter = 0;
  for (const lot of rs.activeLots) {
    balanceAfter += updatedLotsMap.has(lot.id) ? updatedLotsMap.get(lot.id)! : lot.remaining;
  }
  for (const update of plan.lotUpdates) {
    if (!rs.activeLots.some((l) => l.id === update.lot_id)) balanceAfter += update.remaining;
  }
  if (plan.fallbackBonusAmount > 0) balanceAfter += plan.fallbackBonusAmount;

  t.update(rs.companyRef, { ai_token_balance: balanceAfter });

  const recordedAllocations: TokenAllocation[] = [
    ...plan.lotUpdates.map((u) => ({ lot_id: u.lot_id, kind: rs.lotsById.get(u.lot_id)?.kind || ('PAID' as const), amount: u.restored_amount })),
    ...(plan.fallbackBonusAmount > 0 ? [{ lot_id: restoreLotId, kind: 'BONUS' as const, amount: plan.fallbackBonusAmount }] : []),
  ];

  const ledgerData: Record<string, any> = {
    type: 'REFUND',
    amount: restoreAmount,
    status: 'COMPLETED',
    description: req.description,
    uid: req.uid ?? null,
    allocations: recordedAllocations,
    balance_after: balanceAfter,
    created_at: FieldValue.serverTimestamp(),
  };
  if (rs.ledgerId) ledgerData.restores = rs.ledgerId;
  t.set(refundRef, ledgerData);

  return { restored: restoreAmount, ledgerId: refundRef.id };
}
