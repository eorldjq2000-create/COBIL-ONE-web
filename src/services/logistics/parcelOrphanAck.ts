import { planTransition, type IssueState } from './parcelIssueTransitions';
import { readIdemSync, writeIdemSync } from './parcelIssueIdemSync';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export interface AckOrphanActor {
  uid: string;
  company_code: string;
  userData?: {
    role?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface AckOrphanTarget {
  cc: string;
  issueId: string;
  reason: string;
  nowMs: number;
}

export interface AckOrphanResult {
  status: number;
  body: {
    state?: IssueState;
    tracking_number?: string;
    code?: string;
    error?: string;
  };
}

export async function ackOrphan(
  db: any,
  actor: AckOrphanActor,
  target: AckOrphanTarget
): Promise<AckOrphanResult> {
  const { cc, issueId, reason, nowMs } = target;

  const role = actor.userData?.role;
  if (role !== 'master' && role !== 'admin') {
    return {
      status: 403,
      body: { error: '관리자 권한이 필요합니다.', code: 'PARCEL_FORBIDDEN' },
    };
  }

  const trimmedReason = reason ? reason.trim() : '';
  if (trimmedReason.length < 5 || trimmedReason.length > 200) {
    return {
      status: 400,
      body: { error: '사유는 앞뒤 공백 제거 후 5자 이상 200자 이하여야 합니다.', code: 'INVALID_INPUT' },
    };
  }

  try {
    const txRes = await db.runTransaction(async (tx: any) => {
      const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
      const issueSnap = await tx.get(issueRef);
      if (!issueSnap.exists) {
        throw Object.assign(new Error('발행 건을 찾을 수 없습니다.'), { status: 404, code: 'ISSUE_NOT_FOUND' });
      }
      const issueData = issueSnap.data();

      if (issueData.state === 'ORPHAN_ACKED') {
        return { issue_id: issueId, state: 'ORPHAN_ACKED' as IssueState, tracking_number: issueData.tracking_number, alreadyAcked: true };
      }
      if (issueData.state !== 'ORPHAN') {
        throw Object.assign(new Error('확인 종결할 수 없는 상태입니다.'), {
          status: 409,
          code: 'INVALID_STATUS',
          state: issueData.state,
        });
      }

      const shipRef = db.collection('Companies').doc(cc).collection('Shipments').doc(issueData.shipment_id);
      const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(issueData.carrier_code);

      const reads: Promise<any>[] = [
        tx.get(shipRef),
        tx.get(contractRef),
        readIdemSync(tx, db, cc, issueData, issueId),
      ];
      if (issueData.coin_ledger_id) {
        reads.push(tx.get(db.collection('Companies').doc(cc).collection('CoinTransactions').doc(issueData.coin_ledger_id)));
      }
      const [shipSnap, contractSnap, idemSync, ledgerSnap] = await Promise.all(reads);

      const shipData = shipSnap.exists ? shipSnap.data() : {};
      const contractDoc = contractSnap.exists ? contractSnap.data() : {};
      const ledgerData = ledgerSnap && ledgerSnap.exists ? ledgerSnap.data() : null;

      const trans = planTransition({
        from: 'ORPHAN',
        to: 'ORPHAN_ACKED',
        counterValues: {
          in_flight: contractDoc.in_flight || 0,
          parcel_issue_pending: shipData.parcel_issue_pending || 0,
        },
        ctx: { actor: 'ACK_ORPHAN' },
      });
      if (!trans.ok) throw Object.assign(new Error(trans.code), { status: 409, code: trans.code });

      tx.set(contractRef, { in_flight: trans.next.in_flight }, { merge: true });
      tx.set(shipRef, { parcel_issue_pending: trans.next.parcel_issue_pending }, { merge: true });
      tx.set(issueRef, {
        state: 'ORPHAN_ACKED',
        acked_reason: reason,
        acked_by: actor.uid,
        acked_at: nowMs,
      }, { merge: true });

      if (issueData.coin_ledger_id && ledgerData?.status === 'PROCESSING') {
        tx.update(
          db.collection('Companies').doc(cc).collection('CoinTransactions').doc(issueData.coin_ledger_id),
          { status: 'COMPLETED' }
        );
      }

      writeIdemSync(tx, idemSync, {
        issueId,
        state: 'ORPHAN_ACKED',
        tracking_number: issueData.tracking_number,
        waybills: shipData.waybills || [],
        nowMs,
      });

      return {
        issue_id: issueId,
        state: 'ORPHAN_ACKED' as IssueState,
        tracking_number: issueData.tracking_number,
        alreadyAcked: false,
      };
    });

    if (!txRes.alreadyAcked) {
      try {
        await logWORMEvent({
          company_code: cc,
          operator_uid: actor.uid,
          actionType: 'PARCEL_ISSUE_ORPHAN_ACK' as any,
          targetModule: 'parcel',
          targetId: issueId,
          reason,
        });
      } catch {
        console.error('[parcel] ack-orphan audit failed', issueId);
      }
    }

    return {
      status: 200,
      body: {
        state: 'ORPHAN_ACKED',
        ...(txRes.tracking_number ? { tracking_number: txRes.tracking_number } : {}),
      },
    };
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    const code = typeof err?.code === 'string' && err.code ? err.code : 'INTERNAL_SERVER_ERROR';
    if (status >= 500) {
      console.error('[parcel] ack-orphan error code:', code);
      return {
        status: 500,
        body: { error: '요청 처리 중 오류가 발생했습니다.', code: 'INTERNAL_SERVER_ERROR' },
      };
    }
    return {
      status,
      body: {
        error: err?.message || '확인 종결 처리 중 오류가 발생했습니다.',
        code,
        ...(err?.state ? { state: err.state } : {}),
      },
    };
  }
}
