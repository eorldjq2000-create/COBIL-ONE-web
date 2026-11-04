import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { AdminSession, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { currentAiTokenBalance } from '@/lib/aiTokenDefaults';
import { kstEndOfDayAfter } from '@/lib/kst';
import { expiresAtFor, readActiveLots, writeLotGrant, TokenLotKind, TokenLotSource } from './tokenLots';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function handleGrantTokens(adminSession: AdminSession, code: string, body: any) {
  const { amount, idempotency_key, reason, kind: rawKind, paid_won, expires_on } = body || {};
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 1000000) {
    return createErrorResponse('INVALID_REQUEST: amount must be an integer between 1 and 1,000,000.', 400);
  }

  const companyRef = adminDb.collection('Companies').doc(code);

  if (!idempotency_key) {
    return createErrorResponse('INVALID_REQUEST: idempotency_key is required (IDEMPOTENCY_KEY_REQUIRED).', 400);
  }

  if (typeof idempotency_key !== 'string' || !UUID_REGEX.test(idempotency_key)) {
    return createErrorResponse('INVALID_REQUEST: idempotency_key must be a valid UUID.', 400);
  }
  if (!reason || typeof reason !== 'string' || reason.trim().length === 0 || reason.trim().length > 200) {
    return createErrorResponse('INVALID_REQUEST: reason must be 1-200 characters.', 400);
  }

  const kind = rawKind ? String(rawKind).toUpperCase() : 'BONUS';
  if (kind !== 'BONUS' && kind !== 'CONTRACT') {
    return createErrorResponse("INVALID_REQUEST: kind must be 'BONUS' or 'CONTRACT'.", 400);
  }
  if (paid_won !== undefined && paid_won !== null && (typeof paid_won !== 'number' || !Number.isInteger(paid_won) || paid_won < 0)) {
    return createErrorResponse('INVALID_REQUEST: paid_won must be an integer >= 0.', 400);
  }
  if (expires_on !== undefined && expires_on !== null && (typeof expires_on !== 'string' || !DATE_REGEX.test(expires_on))) {
    return createErrorResponse('INVALID_REQUEST: expires_on must be YYYY-MM-DD.', 400);
  }

  const lotId = `GRANT_${idempotency_key}`;
  const ledgerId = `GRANT_${idempotency_key}`;
  const ledgerRef = companyRef.collection('CoinTransactions').doc(ledgerId);
  const lotRef = companyRef.collection('TokenLots').doc(lotId);
  let isDuplicate = false, isNotHourlyInvoiced = false, beforeBalance = 0, afterBalance = 0;

  try {
    await adminDb.runTransaction(async (t) => {
      const [ledgerSnap, lotSnap, companySnap] = await Promise.all([
        t.get(ledgerRef), t.get(lotRef), t.get(companyRef),
      ]);
      const companyExists = companySnap.exists;
      const companyData = companyExists ? (companySnap.data() || {}) : {};
      const isMigrated = Boolean(companyData.token_lots_migrated_at);

      if (ledgerSnap.exists || (isMigrated && lotSnap.exists)) {
        isDuplicate = true;
        afterBalance = beforeBalance = companyExists ? currentAiTokenBalance(companyData) : 0;
        return;
      }
      if (!companyExists) throw new Error('NOT_FOUND: Company does not exist.');

      beforeBalance = currentAiTokenBalance(companyData);
      if (kind === 'CONTRACT' && companyData.token_contract_mode !== 'INVOICED') {
        isNotHourlyInvoiced = true;
        return;
      }

      let activeLotsRemainingSum = 0;
      if (isMigrated) {
        const activeLots = await readActiveLots(t, companyRef);
        activeLotsRemainingSum = activeLots
          .filter((l) => l.id !== lotId)
          .reduce((acc, l) => acc + (l.remaining || 0), 0);
      }

      const expiresAt = kind === 'CONTRACT'
        ? (expires_on ? kstEndOfDayAfter(new Date(`${expires_on}T00:00:00+09:00`), { days: 0 }) : null)
        : expiresAtFor('BONUS', new Date());

      const writeRes = writeLotGrant(
        t, companyRef,
        { migrated: isMigrated, balance: beforeBalance, activeLotsRemainingSum },
        {
          id: lotId, kind: (kind === 'CONTRACT' ? 'PAID' : 'BONUS') as TokenLotKind,
          source: (kind === 'CONTRACT' ? 'CONTRACT' : 'ADMIN_GRANT') as TokenLotSource,
          granted: amount, paid_won: kind === 'CONTRACT' ? (paid_won ?? null) : null,
          purchased_at: new Date(), expires_at: expiresAt, payment_id: null,
          grant_reason: reason.trim(), granted_by: adminSession.email || adminSession.uid, idempotency_key,
        },
        { id: ledgerId, type: 'GRANT', description: reason.trim(), uid: adminSession.uid, idempotency_key }
      );
      afterBalance = writeRes.balanceAfter;
    });

    if (isNotHourlyInvoiced) return createErrorResponse('NOT_INVOICED: Company is not in INVOICED contract mode.', 400);
    if (isDuplicate) return NextResponse.json({ success: true, duplicate: true, balance: afterBalance });

    await logAuditEvent('GRANT_AI_TOKENS', adminSession, {
      companyCode: code, amount, beforeBalance, afterBalance, kind, reason: reason.trim(), idempotency_key,
    });
    return NextResponse.json({ success: true, amount, balance: afterBalance });
  } catch (err: any) {
    if (err.message?.startsWith('NOT_FOUND:')) return createErrorResponse(err.message, 404);
    return createErrorResponse('Internal server error', 500);
  }
}

export async function handleSetTokenContractMode(adminSession: AdminSession, code: string, body: any) {
  if (!adminSession.superAdmin) {
    return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
  }
  const mode = body?.mode;
  if (mode !== 'STANDARD' && mode !== 'INVOICED') {
    return createErrorResponse("INVALID_REQUEST: mode must be 'STANDARD' or 'INVOICED'.", 400);
  }
  const note = body.note !== undefined && body.note !== null ? String(body.note).trim() : '';
  if (note.length > 200) {
    return createErrorResponse('INVALID_REQUEST: note must be at most 200 characters.', 400);
  }

  const companyRef = adminDb.collection('Companies').doc(code);
  const companyDoc = await companyRef.get();
  if (!companyDoc.exists) return createErrorResponse('NOT_FOUND: Company does not exist.', 404);

  const updates = {
    token_contract_mode: mode, token_contract_note: note,
    token_contract_set_by: adminSession.email || adminSession.uid,
    token_contract_set_at: FieldValue.serverTimestamp(),
  };
  await companyRef.update(updates);
  await logAuditEvent('SET_TOKEN_CONTRACT_MODE', adminSession, {
    companyCode: code, mode, note, setBy: adminSession.email || adminSession.uid,
  });
  return NextResponse.json({ success: true, mode });
}
