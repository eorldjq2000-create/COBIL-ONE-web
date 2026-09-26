import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { NotificationTriggerService } from '@/services/notification-trigger.service';

export interface ProcessTokenExpiryResult {
  expired_lots: number;
  expired_tokens: number;
  notices: number;
  companies_failed: number;
  liability_won: number;
}

function toDate(d: any): Date | null {
  if (!d) return null;
  if (d instanceof Date) return d;
  if (d.toDate) return d.toDate();
  const p = new Date(d);
  return isNaN(p.getTime()) ? null : p;
}

function extractCompanyCode(doc: any): string | null {
  if (!doc?.ref?.path) return doc?.ref?.parent?.parent?.id || null;
  const parts = doc.ref.path.split('/');
  const idx = parts.indexOf('TokenLots');
  return idx > 0 ? parts[idx - 1] : doc.ref.parent?.parent?.id || null;
}

export async function processTokenExpiry(db: any, now: Date = new Date()): Promise<ProcessTokenExpiryResult> {
  const nowMs = now.getTime();
  const thirtyDaysMs = nowMs + 30 * 24 * 60 * 60 * 1000;

  const lotsSnap = await db.collectionGroup('TokenLots')
    .select('status', 'kind', 'remaining', 'granted', 'paid_won', 'expires_at', 'notice_sent_at').get();

  const candidateCompanies = new Set<string>();
  for (const doc of lotsSnap.docs) {
    const data = doc.data() || {};
    const cc = extractCompanyCode(doc);
    if (!cc) continue;
    const exp = toDate(data.expires_at);
    const isExp = data.status === 'ACTIVE' && exp && exp.getTime() <= nowMs;
    const isSoon = data.status === 'ACTIVE' && exp && exp.getTime() > nowMs && exp.getTime() <= thirtyDaysMs && !data.notice_sent_at;
    if (isExp || isSoon) candidateCompanies.add(cc);
  }

  let expired_lots = 0;
  let expired_tokens = 0;
  let notices = 0;
  let companies_failed = 0;
  const actuallyExpiredLotIds = new Set<string>();

  for (const cc of candidateCompanies) {
    try {
      const pendingNotice = await db.runTransaction(async (t: any) => {
        const companyRef = db.collection('Companies').doc(cc);
        const lotsQuery = companyRef.collection('TokenLots').where('status', '==', 'ACTIVE');
        const [companySnap, companyLotsSnap] = await Promise.all([t.get(companyRef), t.get(lotsQuery)]);

        if (!companySnap.exists) return;
        const companyData = companySnap.data() || {};
        if (companyData.token_contract_mode === 'INVOICED') return;

        const activeLots = companyLotsSnap.docs.map((d: any) => ({ id: d.id, ref: d.ref, data: d.data() || {} }));
        const toExpire: typeof activeLots = [];
        const toNotify: typeof activeLots = [];

        for (const lot of activeLots) {
          const exp = toDate(lot.data.expires_at);
          if (!exp) continue;
          if (exp.getTime() <= nowMs) toExpire.push(lot);
          else if (exp.getTime() <= thirtyDaysMs && !lot.data.notice_sent_at) toNotify.push(lot);
        }

        if (toExpire.length > 0) {
          let companyExpiredTokens = 0;
          const allocations: Array<{ lot_id: string; kind: 'PAID' | 'BONUS'; amount: number }> = [];

          for (const lot of toExpire) {
            const rem = typeof lot.data.remaining === 'number' ? lot.data.remaining : 0;
            companyExpiredTokens += rem;
            allocations.push({ lot_id: lot.id, kind: lot.data.kind, amount: rem });
            t.update(lot.ref, {
              status: 'EXPIRED', expired_tokens: rem, remaining: 0,
              expired_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp(),
            });
            actuallyExpiredLotIds.add(lot.id);
          }

          const expIds = new Set(toExpire.map((l: any) => l.id));
          const newBalance = activeLots.filter((l: any) => !expIds.has(l.id))
            .reduce((sum: number, l: any) => sum + (typeof l.data.remaining === 'number' ? l.data.remaining : 0), 0);

          t.update(companyRef, { ai_token_balance: newBalance });
          const ledgerRef = companyRef.collection('CoinTransactions').doc();
          t.set(ledgerRef, {
            type: 'EXPIRE', amount: -companyExpiredTokens, status: 'COMPLETED',
            description: '유효기간 만료 토큰 소멸', uid: null, allocations,
            balance_after: newBalance, created_at: FieldValue.serverTimestamp(),
          });

          expired_lots += toExpire.length;
          expired_tokens += companyExpiredTokens;
        }

        let notificationPayload: any = null;
        if (toNotify.length > 0) {
          for (const lot of toNotify) {
            t.update(lot.ref, {
              notice_sent_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp(),
            });
          }

          let earliestDate: Date | null = null;
          let paidTokens = 0;
          let bonusTokens = 0;
          for (const lot of toNotify) {
            const exp = toDate(lot.data.expires_at)!;
            if (!earliestDate || exp.getTime() < earliestDate.getTime()) earliestDate = exp;
            const rem = typeof lot.data.remaining === 'number' ? lot.data.remaining : 0;
            if (lot.data.kind === 'PAID') paidTokens += rem; else bonusTokens += rem;
          }

          const dateStr = earliestDate ? toKstDateString(earliestDate) : toKstDateString(now);
          const message = `${dateStr}에 유료 ${paidTokens}·보너스 ${bonusTokens} 토큰이 만료됩니다. 유료 토큰은 만료 전 환불을 요청할 수 있습니다.`;
          notificationPayload = {
            type: 'WARNING', title: '[AI 토큰] 만료 예정', message, link: '/settings?tab=ai',
          };
        }
        return notificationPayload;
      });

      if (pendingNotice) {
        try {
          await NotificationTriggerService.sendNotification(cc, pendingNotice);
          notices++;
        } catch (err) {
          console.warn(`[TokenExpiry] Failed sending notification for company ${cc}:`, err);
        }
      }
    } catch (err) {
      companies_failed++;
      console.error(`[TokenExpiry] Failed processing for company ${cc}:`, err);
    }
  }

  let paid_outstanding_won = 0;
  let paid_outstanding_tokens = 0;
  let paid_lots = 0;
  const liabilityCompanies = new Set<string>();

  for (const doc of lotsSnap.docs) {
    const data = doc.data() || {};
    if (data.kind !== 'PAID') continue;
    if (data.status !== 'ACTIVE' && data.status !== 'REFUND_PENDING') continue;
    if (actuallyExpiredLotIds.has(doc.id)) continue;
    if (data.paid_won === null || data.paid_won === undefined) continue;

    const paidWon = Number(data.paid_won);
    const granted = Number(data.granted);
    if (isNaN(paidWon) || isNaN(granted) || granted <= 0) continue;
    const rem = typeof data.remaining === 'number' ? data.remaining : 0;
    if (rem <= 0) continue;

    paid_outstanding_won += Number((BigInt(rem) * BigInt(Math.floor(paidWon))) / BigInt(granted));
    paid_outstanding_tokens += rem;
    paid_lots++;
    const cc = extractCompanyCode(doc);
    if (cc) liabilityCompanies.add(cc);
  }

  const liabilityData: Record<string, any> = {
    paid_outstanding_won, paid_outstanding_tokens, paid_lots,
    companies: liabilityCompanies.size,
    computed_at: FieldValue.serverTimestamp(),
  };
  if (companies_failed === 0) {
    liabilityData.run_date = toKstDateString(now);
  }

  await db.collection('AdminMetrics').doc('token_liability').set(liabilityData, { merge: true });

  return { expired_lots, expired_tokens, notices, companies_failed, liability_won: paid_outstanding_won };
}
