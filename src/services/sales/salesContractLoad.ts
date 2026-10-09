import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { type ClientPriceDoc, isValidDateString, itemPriceKey, priceDocId } from '@/lib/sales/clientPrice';
import { planContractLines, type ItemMasterSummary, type PlanContractLinesResult, type PlanQuotationItem } from '@/lib/sales/contracts/contractPlan';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { listCompanyItems, type CompanyItem } from '@/lib/inventory/companyItems';

export class SalesContractError extends Error {
  constructor(public readonly code: string, message: string, public readonly status?: number, public readonly extra?: Record<string, unknown>) {
    super(message);
    this.name = 'SalesContractError';
  }
}

function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

const baseSchema = z.object({
  quotation_id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/, 'quotation_id 형식이 올바르지 않습니다.'),
  client_id: z.string().min(1).max(128).optional(),
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '시작일 형식이 올바르지 않습니다.'),
  valid_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '종료일 형식이 올바르지 않습니다.'),
  resolutions: z.record(z.string(), z.literal('SHORTEN')).optional(),
});
const previewSchema = baseSchema.strict();
const confirmSchema = baseSchema.extend({
  payment_terms: z.string().max(200).optional().default(''),
  delivery_terms: z.string().max(200).optional().default(''),
  special_terms: z.string().max(1000).optional().default(''),
  plan_hash: z.string().regex(/^[a-fA-F0-9]{64}$/, 'plan_hash는 64자리 16진수여야 합니다.'),
}).strict();

export type ValidatedContractRequest = z.infer<typeof confirmSchema>;

export function validateContractRequest(body: unknown, mode: 'preview' | 'confirm' = 'confirm', todayKst?: string): ValidatedContractRequest {
  if (!body || typeof body !== 'object') throw new SalesContractError('INVALID_INPUT', '요청 본문이 올바르지 않습니다.', 400);
  if ('company_code' in body) throw new SalesContractError('INVALID_INPUT', 'company_code는 요청 본문에 포함할 수 없습니다.', 400);

  const schema = mode === 'preview' ? previewSchema : confirmSchema;
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue && (issue.path[0] === 'valid_from' || issue.path[0] === 'valid_to')) {
      throw new SalesContractError('INVALID_PERIOD', issue.message, 400);
    }
    throw new SalesContractError('INVALID_INPUT', issue?.message || '요청 본문이 올바르지 않습니다.', 400);
  }
  const data = parsed.data;
  if (!isValidDateString(data.valid_from) || !isValidDateString(data.valid_to)) {
    throw new SalesContractError('INVALID_PERIOD', '시작일 또는 종료일 형식이 올바르지 않습니다.', 400);
  }
  if (data.valid_from > data.valid_to) throw new SalesContractError('INVALID_PERIOD', '시작일이 종료일보다 늦을 수 없습니다.', 400);
  if (todayKst && data.valid_from < todayKst) throw new SalesContractError('START_IN_PAST', '시작일은 오늘 이후여야 합니다.', 400);
  if (diffDays(data.valid_from, data.valid_to) > 3650) throw new SalesContractError('PERIOD_TOO_LONG', '계약 기간은 3,650일을 초과할 수 없습니다.', 400);

  return data as ValidatedContractRequest;
}

export interface ContractLoadedInputs {
  quotationSnap: any; quotation: any; clientSnap: any; client: any; clientId: string;
  itemMasters: ItemMasterSummary[]; priceDocs: ClientPriceDoc[]; companyRef: any;
}

async function getDocSnap(reader: any, ref: any) {
  return reader.get ? reader.get(ref) : ref.get();
}

export async function loadContractInputs(
  reader: any, cc: string, auth: { uid: string; userData: any },
  req: { quotation_id: string; client_id?: string }, preloadedItems?: CompanyItem[], dbInstance?: any
): Promise<ContractLoadedInputs> {
  const db = dbInstance || getAdminDb();
  const qRef = db.collection('Companies').doc(cc).collection('Quotations').doc(req.quotation_id);
  const qSnap = await getDocSnap(reader, qRef);
  if (!qSnap?.exists) throw new SalesContractError('QUOTATION_NOT_FOUND', '해당 견적서를 찾을 수 없습니다.', 404);
  const qData = qSnap.data() as any;

  if (qData.contract_id) throw new SalesContractError('ALREADY_CONTRACTED', '이미 계약으로 전환된 견적서입니다.', 409, { contract_id: qData.contract_id, contract_no: qData.contract_no });
  if (qData.status === 'REJECTED') throw new SalesContractError('QUOTATION_REJECTED', '반려된 견적서는 계약으로 전환할 수 없습니다.', 409);

  const switchOn = await readBranchSwitch(db, cc);
  if (switchOn && !canSeeDoc(auth.userData, true, qData, auth.uid)) {
    throw new SalesContractError('CONTRACT_FORBIDDEN', '해당 지점의 견적서에 접근할 수 없습니다.', 403);
  }

  const clientId = qData.client_id || req.client_id;
  if (!clientId) throw new SalesContractError('CLIENT_REQUIRED', '거래처 지정이 필요합니다.', 400);

  const clientRef = db.collection('Companies').doc(cc).collection('Clients').doc(clientId);
  const clientSnap = await getDocSnap(reader, clientRef);
  if (!clientSnap?.exists) throw new SalesContractError('CLIENT_NOT_FOUND', '해당 거래처를 찾을 수 없습니다.', 404);
  const clientData = clientSnap.data() as { client_name?: string; is_deleted?: boolean; status?: string } | undefined;
  if (clientData?.is_deleted || clientData?.status === 'INACTIVE') {
    throw new SalesContractError('CLIENT_NOT_FOUND', '비활성화되었거나 삭제된 거래처입니다.', 404);
  }

  const rawItems = preloadedItems ?? (await listCompanyItems(db, cc));
  const itemMasters: ItemMasterSummary[] = rawItems.map(it => ({
    id: it.id, sku_code: (it.data?.sku_code as string) ?? null, item_name: (it.data?.item_name as string) ?? '', spec: (it.data?.spec as string) ?? null,
  }));

  const masterMap = new Map(itemMasters.map(m => [m.id, m]));
  const docIdsSet = new Set<string>();
  for (const it of (qData.items || [])) {
    const master = masterMap.get(it.item_id);
    const itemKey = itemPriceKey(master ? { id: master.id, sku_code: master.sku_code || undefined } : null, null);
    if (itemKey) docIdsSet.add(priceDocId(clientId, itemKey));
  }

  const docIds = Array.from(docIdsSet);
  let priceDocs: ClientPriceDoc[] = [];
  if (docIds.length > 0) {
    const priceRefs = docIds.map(id => db.collection('Companies').doc(cc).collection('ClientPrices').doc(id));
    const snaps = reader.getAll ? await reader.getAll(...priceRefs) : await Promise.all(priceRefs.map((r: any) => getDocSnap(reader, r)));
    priceDocs = snaps.filter((s: any) => s.exists).map((s: any) => ({ id: s.id, ...(s.data() as object) } as ClientPriceDoc));
  }

  return {
    quotationSnap: qSnap, quotation: qData, clientSnap, client: clientData, clientId, itemMasters, priceDocs, companyRef: db.collection('Companies').doc(cc),
  };
}

export function buildPlan(
  inputs: ContractLoadedInputs,
  req: { valid_from: string; valid_to: string; resolutions?: Record<number | string, 'SHORTEN'> },
  todayKst: string,
  opts: { resume_previous?: boolean; contract_id?: string; contract_no?: string } = { resume_previous: true }
): PlanContractLinesResult {
  return planContractLines({
    quotation_items: (inputs.quotation.items || []) as PlanQuotationItem[],
    client_id: inputs.clientId,
    valid_from: req.valid_from,
    valid_to: req.valid_to,
    vat_included: Boolean(inputs.quotation.vat_included),
    todayKst,
    item_masters: inputs.itemMasters,
    price_docs: inputs.priceDocs,
    resolutions: req.resolutions,
    resume_previous: opts.resume_previous ?? true,
    contract_id: opts.contract_id,
    contract_no: opts.contract_no,
    quotation_meta: { valid_until: inputs.quotation.valid_until, status: inputs.quotation.status, sales_order_id: inputs.quotation.sales_order_id },
  });
}
