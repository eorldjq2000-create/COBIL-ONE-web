import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { isValidDateString, type ClientPriceDoc, ClientPriceError } from '@/lib/sales/clientPrice';
import { planTermination, type TerminateContractTarget } from '@/lib/sales/contracts/contractTerminate';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { SalesContractError } from './salesContractLoad';

export interface TerminateContractResult {
  contract_id: string;
  terminated_on: string;
  lines: Array<{ line_no: number; action: string }>;
}

const terminateSchema = z.object({
  terminated_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '해지일 형식이 올바르지 않습니다.'),
  reason: z.string().transform(s => s.trim()).refine(s => s.length >= 1 && s.length <= 200, {
    message: '해지 사유는 1~200자여야 합니다.',
  }),
}).strict();

export async function terminateContract(
  db: any,
  auth: { uid: string; company_code: string; userData: any },
  contractId: string,
  body: unknown,
  idempotencyKey: string,
  todayKst: string
): Promise<TerminateContractResult> {
  if (!idempotencyKey || !/^[a-zA-Z0-9_-]{8,128}$/.test(idempotencyKey)) {
    throw new SalesContractError('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요합니다.', 400);
  }

  if (!body || typeof body !== 'object') {
    throw new SalesContractError('INVALID_INPUT', '요청 본문이 올바르지 않습니다.', 400);
  }

  const parsed = terminateSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (
      issue &&
      (issue.path[0] === 'reason' ||
        (body as any)?.reason === undefined ||
        typeof (body as any)?.reason !== 'string' ||
        (body as any).reason.trim().length === 0)
    ) {
      throw new SalesContractError('INVALID_TERMINATE_REASON', '해지 사유는 1~200자여야 합니다.', 400);
    }
    if (issue && issue.path[0] === 'terminated_on') {
      throw new SalesContractError('INVALID_PERIOD', '해지일 형식이 올바르지 않습니다.', 400);
    }
    throw new SalesContractError('INVALID_INPUT', issue?.message || '요청 본문이 올바르지 않습니다.', 400);
  }

  if (!isValidDateString(parsed.data.terminated_on)) {
    throw new SalesContractError('INVALID_PERIOD', '해지일 형식이 올바르지 않습니다.', 400);
  }

  const cc = auth.company_code;
  const reqHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const idempRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(idempotencyKey);

  try {
    return await db.runTransaction(async (tx: any) => {
      const idempSnap = await tx.get(idempRef);
      if (idempSnap.exists) {
        const data = idempSnap.data() as any;
        if (data?.request_hash && data.request_hash !== reqHash) {
          throw new SalesContractError('IDEMPOTENCY_KEY_REUSED', '동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 409);
        }
        return data.result as TerminateContractResult;
      }

      const contractRef = db.collection('Companies').doc(cc).collection('SalesContracts').doc(contractId);
      const contractSnap = await tx.get(contractRef);
      if (!contractSnap.exists) {
        throw new SalesContractError('CONTRACT_NOT_FOUND', '계약을 찾을 수 없습니다.', 404);
      }
      const contractData = contractSnap.data() as any;

      const companyRef = db.collection('Companies').doc(cc);
      const companySnap = await tx.get(companyRef);
      const switchOn = companySnap.exists ? companySnap.data()?.branch_isolation === true : false;
      if (!canSeeDoc(auth.userData, switchOn, contractData, auth.uid)) {
        throw new SalesContractError('CONTRACT_FORBIDDEN', '지점 권한이 없습니다.', 403);
      }

      const rawLines = Array.isArray(contractData.lines) ? contractData.lines : [];
      const priceDocIds = Array.from(new Set(rawLines.map((l: any) => l.price_doc_id).filter(Boolean))) as string[];
      const priceDocRefs = priceDocIds.map(docId => db.collection('Companies').doc(cc).collection('ClientPrices').doc(docId));
      const priceDocSnaps = priceDocRefs.length > 0 ? await tx.getAll(...priceDocRefs) : [];
      const priceDocs: ClientPriceDoc[] = priceDocSnaps
        .filter((s: any) => s.exists)
        .map((s: any) => ({ id: s.id, ...(s.data() as any) }));

      const contractTarget: TerminateContractTarget = {
        id: contractId,
        contract_no: contractData.contract_no,
        status: contractData.status,
        valid_from: contractData.valid_from,
        valid_to: contractData.valid_to,
        lines: rawLines,
      };

      let planResult;
      try {
        planResult = planTermination(contractTarget, priceDocs, todayKst, parsed.data.terminated_on);
      } catch (err: any) {
        if (err instanceof ClientPriceError) {
          const status = err.code === 'NOT_ACTIVE' ? 409 : 400;
          throw new SalesContractError(err.code, err.message, status);
        }
        throw err;
      }

      for (const upDoc of planResult.updated_price_docs) {
        const docRef = db.collection('Companies').doc(cc).collection('ClientPrices').doc(upDoc.id);
        tx.set(docRef, {
          periods: upDoc.periods,
          rev: upDoc.rev,
          updated_at: FieldValue.serverTimestamp(),
          updated_by: auth.uid,
        }, { merge: true });
      }

      const changesCol = db.collection('Companies').doc(cc).collection('ClientPriceChanges');
      for (const lp of planResult.line_plans) {
        const changeRef = changesCol.doc();
        tx.set(changeRef, {
          price_id: lp.price_doc_id,
          source: 'CONTRACT',
          action: 'CONTRACT_TERMINATE',
          contract_id: contractId,
          line_plan: lp,
          by: auth.uid,
          at: FieldValue.serverTimestamp(),
        });
      }

      tx.update(contractRef, {
        status: 'TERMINATED',
        terminated_on: planResult.terminated_on,
        terminated_by: auth.uid,
        terminated_at: FieldValue.serverTimestamp(),
        terminate_reason: parsed.data.reason,
        updated_at: FieldValue.serverTimestamp(),
      });

      const result: TerminateContractResult = {
        contract_id: contractId,
        terminated_on: planResult.terminated_on,
        lines: planResult.line_plans.map(lp => ({
          line_no: lp.line_no,
          action: lp.action,
        })),
      };

      tx.set(idempRef, {
        action: 'TERMINATE_CONTRACT',
        request_hash: reqHash,
        contract_id: contractId,
        result,
        created_at: FieldValue.serverTimestamp(),
      });

      return result;
    });
  } catch (err: any) {
    if (err?.code === 10 || err?.code === 'ABORTED' || err?.message?.includes('contention')) {
      throw new SalesContractError('PRICE_REV_CONFLICT', '다른 사용자가 단가표를 변경했습니다. 다시 시도해 주세요.', 409);
    }
    throw err;
  }
}
