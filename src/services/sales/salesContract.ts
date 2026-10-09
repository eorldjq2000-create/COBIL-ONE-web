import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { docBranchUid } from '@/lib/branch/docBranch';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { type PlannedLine } from '@/lib/sales/contracts/contractPlan';
import {
  SalesContractError,
  loadContractInputs,
  buildPlan,
  type ValidatedContractRequest,
} from './salesContractLoad';

export function formatPreviewLines(lines: PlannedLine[]) {
  return lines.map(l => ({
    line_no: l.line_no, item_name: l.item_name, spec: l.spec, quote_unit_price: l.quote_unit_price,
    unit_price: l.unit_price, rounded: l.rounded, status: l.status,
    ...(l.reason_code ? { reason_code: l.reason_code } : {}),
    ...(l.overlap ? {
      overlap: {
        valid_from: l.overlap.valid_from, valid_to: l.overlap.valid_to, unit_price: l.overlap.unit_price,
        can_shorten: l.overlap.can_shorten, shorten_to: l.overlap.shorten_to,
      },
    } : {}),
  }));
}

export async function confirmContract(
  db: any,
  auth: { uid: string; company_code: string; userData: any },
  body: ValidatedContractRequest,
  idempotencyKey: string,
  todayKst: string
): Promise<{ status: 200 | 201; contract_id: string; contract_no: string; warnings: string[] }> {
  const cc = auth.company_code;
  const reqHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const idempRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(idempotencyKey);

  const preIdempSnap = await idempRef.get();
  if (preIdempSnap.exists) {
    const data = preIdempSnap.data() as any;
    if (data?.request_hash && data.request_hash !== reqHash) {
      throw new SalesContractError('IDEMPOTENCY_KEY_REUSED', '동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 409);
    }
    return { status: 200, contract_id: data?.contract_id, contract_no: data?.contract_no, warnings: data?.warnings ?? [] };
  }

  const contractNo = await generateDocNumber({ company_code: cc, prefix: 'SC' });
  const preloadedItems = await listCompanyItems(db, cc);

  try {
    return await db.runTransaction(async (tx: any) => {
      const idempSnap = await tx.get(idempRef);
      if (idempSnap.exists) {
        const data = idempSnap.data() as any;
        if (data?.request_hash && data.request_hash !== reqHash) {
          throw new SalesContractError('IDEMPOTENCY_KEY_REUSED', '동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 409);
        }
        return { status: 200, contract_id: data?.contract_id, contract_no: data?.contract_no, warnings: data?.warnings ?? [] };
      }

      const inputs = await loadContractInputs(tx, cc, auth, body, preloadedItems, db);
      const companySnap = await tx.get(inputs.companyRef);
      const companyData = companySnap.data() as any;

      const contractRef = db.collection('Companies').doc(cc).collection('SalesContracts').doc();
      const contractId = contractRef.id;

      const plan = buildPlan(inputs, body, todayKst, { resume_previous: true, contract_id: contractId, contract_no: contractNo });
      if (plan.plan_hash !== body.plan_hash) {
        const preview = { lines: formatPreviewLines(plan.lines), warnings: plan.warnings, can_confirm: plan.can_confirm, plan_hash: plan.plan_hash };
        throw new SalesContractError('PREVIEW_STALE', '단가표 또는 견적이 변경되었습니다.', 409, { preview });
      }
      if (!plan.can_confirm) {
        throw new SalesContractError('LINES_BLOCKED', '계약으로 전환할 수 없는 품목이 포함되어 있습니다.', 409);
      }

      const warnings = [...plan.warnings];
      const docProfile = companyData?.document_profile as Record<string, any> | undefined;
      let seller: Record<string, unknown>;
      if (docProfile && (docProfile.company_name || docProfile.biz_no)) {
        seller = {
          company_name: docProfile.company_name || companyData?.company_name || '', biz_no: docProfile.biz_no || '',
          ceo_name: docProfile.ceo_name || docProfile.ceo || '', address: docProfile.address || '', phone: docProfile.phone || '',
        };
      } else {
        seller = { company_name: companyData?.company_name || '' };
        warnings.push('SELLER_PROFILE_MISSING');
      }

      const qData = inputs.quotation;
      const cData = inputs.client;
      const client = {
        name: (qData.client?.name || qData.client_name || cData?.client_name || cData?.name || '') as string,
        biz_no: (qData.client?.biz_no || qData.client_biz_no || cData?.biz_no || cData?.business_number || cData?.bizNumber || '') as string,
        ceo: (qData.client?.ceo || qData.client_ceo || cData?.ceo || cData?.ceo_name || cData?.representative || '') as string,
        address: (qData.client?.address || qData.client_address || cData?.address || '') as string,
      };

      const contractLines = plan.lines.map(l => ({
        line_no: l.line_no, item_id: l.item_id, sku_code: l.sku_code ?? null, item_name: l.item_name,
        spec: l.spec ?? '', quote_unit_price: l.quote_unit_price, unit_price: l.unit_price, rounded: l.rounded,
        price_doc_id: l.price_doc_id, price_version: l.new_period?.version ?? 0,
        ...(l.shortened_prev ? { shortened_prev: l.shortened_prev } : {}),
        ...(l.resumed_period ? { resumed_version: l.resumed_period.version } : {}),
      }));

      // 3. 쓰기: 단가표 문서별 반영
      const priceDocGroups = new Map<string, typeof plan.lines>();
      for (const l of plan.lines) {
        const grp = priceDocGroups.get(l.price_doc_id) ?? [];
        grp.push(l);
        priceDocGroups.set(l.price_doc_id, grp);
      }

      for (const [pDocId, groupLines] of priceDocGroups.entries()) {
        const existingDoc = inputs.priceDocs.find(p => p.id === pDocId);
        const periods = [...(existingDoc?.periods ?? [])];
        for (const l of groupLines) {
          if (l.shortened_prev) {
            const prevP = periods.find(p => p.version === l.overlap?.version || p.valid_to === l.shortened_prev?.old_valid_to);
            if (prevP) {
              prevP.valid_to = l.shortened_prev.new_valid_to;
              prevP.version = l.shortened_prev.version;
            }
          }
          if (l.new_period) periods.push(l.new_period);
          if (l.resumed_period) periods.push(l.resumed_period);
        }
        while (periods.length > 20) {
          const pIdx = periods.findIndex(p => p.valid_to !== null && p.valid_to < todayKst);
          if (pIdx !== -1) periods.splice(pIdx, 1);
          else break;
        }
        const finalRev = Math.max(existingDoc?.rev ?? 0, ...periods.map(p => p.version));
        const priceRef = db.collection('Companies').doc(cc).collection('ClientPrices').doc(pDocId);
        const firstLine = groupLines[0];
        tx.set(priceRef, {
          client_id: inputs.clientId, client_name: client.name, item_key: pDocId.split('|')[1] || '',
          item_id: firstLine.item_id, sku_code: firstLine.sku_code ?? null, item_name: firstLine.item_name,
          periods, rev: finalRev, company_code: cc, updated_at: FieldValue.serverTimestamp(), updated_by: auth.uid,
          ...(existingDoc ? {} : { created_at: FieldValue.serverTimestamp() }),
        }, { merge: true });
      }

      const changesCol = db.collection('Companies').doc(cc).collection('ClientPriceChanges');
      for (const l of plan.lines) {
        tx.set(changesCol.doc(), {
          price_id: l.price_doc_id, client_id: inputs.clientId, item_id: l.item_id, item_name: l.item_name,
          source: 'CONTRACT', action: 'CONTRACT_CREATE', contract_id: contractId, contract_no: contractNo,
          after: l.new_period, shortened_prev: l.shortened_prev ?? null, resumed_period: l.resumed_period ?? null,
          by: auth.uid, at: FieldValue.serverTimestamp(),
        });
      }

      const branchUid = docBranchUid({ actor: auth.userData, source: qData });
      tx.set(contractRef, {
        contract_no: contractNo, quotation_id: body.quotation_id, quotation_no: qData.quotation_no || '',
        quotation_revision: Number(qData.revision || qData.quotation_revision || 1), client_id: inputs.clientId,
        client, seller, valid_from: body.valid_from, valid_to: body.valid_to,
        payment_terms: body.payment_terms || qData.payment_terms || '', delivery_terms: body.delivery_terms || qData.delivery_terms || '',
        special_terms: body.special_terms || '', quote_vat_included: Boolean(qData.vat_included), lines: contractLines,
        status: 'ACTIVE', signed_on: null, resume_previous: true, branch_id: qData.branch_id || '',
        branch_uid: branchUid, created_by: auth.uid, created_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp(),
        idempotency_key: idempotencyKey,
      });

      const qRef = db.collection('Companies').doc(cc).collection('Quotations').doc(body.quotation_id);
      tx.update(qRef, { contract_id: contractId, contract_no: contractNo, contracted_at: FieldValue.serverTimestamp() });

      tx.set(idempRef, {
        action: 'CONVERT_TO_CONTRACT', request_hash: reqHash, contract_id: contractId,
        contract_no: contractNo, warnings, created_at: FieldValue.serverTimestamp(),
      });

      return { status: 201, contract_id: contractId, contract_no: contractNo, warnings };
    });
  } catch (err: any) {
    if (err?.code === 10 || err?.code === 'ABORTED' || err?.message?.includes('contention')) {
      throw new SalesContractError('PRICE_REV_CONFLICT', '다른 사용자가 단가표를 변경했습니다. 다시 시도해 주세요.', 409);
    }
    throw err;
  }
}
