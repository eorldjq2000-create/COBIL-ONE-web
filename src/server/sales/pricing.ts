import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { calculateTaxAmount } from '../finance/tax';
import { MAX_BIGINT } from './schema';

export interface ValidatedLine {
  id: string;
  lineNo: number;
  itemId: string;
  quantity: bigint;
  unitPrice: bigint;
  supplyAmount: bigint;
  taxAmount: bigint;
  deliveryDueDate: string | null;
}

export async function validateParty(
  client: PoolClient,
  companyId: string,
  partyId: string
): Promise<{ id: string; legal_name: string; party_code: string }> {
  const res = await client.query(
    `SELECT id, legal_name, party_code, status
     FROM app.party
     WHERE id = $1 AND company_id = $2`,
    [partyId, companyId]
  );
  if (res.rowCount === 0) {
    throw new HttpError(400, 'PARTY_NOT_FOUND', '해당 거래처를 찾을 수 없습니다');
  }
  const party = res.rows[0];
  if (party.status !== 'ACTIVE') {
    throw new HttpError(400, 'PARTY_INACTIVE', '거래처가 활성 상태가 아닙니다');
  }
  return party;
}

export async function validateContract(
  client: PoolClient,
  companyId: string,
  contractId: string,
  partyId: string
): Promise<{ id: string; status: string }> {
  const res = await client.query(
    `SELECT id, party_id, status, starts_on, ends_on
     FROM app.sales_contract
     WHERE id = $1 AND company_id = $2`,
    [contractId, companyId]
  );
  if (res.rowCount === 0) {
    throw new HttpError(400, 'CONTRACT_NOT_FOUND', '해당 계약을 찾을 수 없습니다');
  }
  const contract = res.rows[0];
  if (contract.party_id !== partyId) {
    throw new HttpError(400, 'CONTRACT_PARTY_MISMATCH', '계약과 거래처가 일치하지 않습니다');
  }
  if (!['DRAFT', 'ACTIVE'].includes(contract.status)) {
    throw new HttpError(400, 'CONTRACT_NOT_VALID', '유효하지 않은 계약 상태입니다');
  }
  return contract;
}

export async function validateAndCalculateLines(
  client: PoolClient,
  companyId: string,
  rawLines: Array<{ item_id: string; quantity: number | string; unit_price: number | string; delivery_due_date?: string }>
): Promise<{ lines: ValidatedLine[]; totalSupply: bigint; totalTax: bigint; totalAmount: bigint }> {
  const itemIds = [...new Set(rawLines.map((l) => l.item_id))];
  const itemsRes = await client.query(
    `SELECT id, sku, status FROM app.item WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [companyId, itemIds]
  );
  const itemMap = new Map(itemsRes.rows.map((r) => [r.id, r]));

  let totalSupply = BigInt(0);
  let totalTax = BigInt(0);
  const validatedLines: ValidatedLine[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const item = itemMap.get(raw.item_id);
    if (!item) {
      throw new HttpError(400, 'ITEM_NOT_FOUND', `품목을 찾을 수 없거나 타사 품목입니다: ${raw.item_id}`);
    }
    if (item.status !== 'ACTIVE') {
      throw new HttpError(400, 'ITEM_INACTIVE', `품목이 활성 상태가 아닙니다: ${item.sku}`);
    }

    const qty = BigInt(raw.quantity);
    const price = BigInt(raw.unit_price);
    if (qty <= BigInt(0)) {
      throw new HttpError(400, 'INVALID_QUANTITY', '수량은 0보다 커야 합니다');
    }
    if (price < BigInt(0)) {
      throw new HttpError(400, 'INVALID_UNIT_PRICE', '단가는 0 이상이어야 합니다');
    }

    const supply = qty * price;
    if (supply > MAX_BIGINT) {
      throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '공급가액이 최대 허용 범위를 초과했습니다');
    }

    const tax = await calculateTaxAmount(client, companyId, supply);
    if (tax > MAX_BIGINT) {
      throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '세액이 최대 허용 범위를 초과했습니다');
    }

    totalSupply += supply;
    totalTax += tax;
    if (totalSupply > MAX_BIGINT || totalTax > MAX_BIGINT || totalSupply + totalTax > MAX_BIGINT) {
      throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '합계 금액이 최대 허용 범위를 초과했습니다');
    }

    validatedLines.push({
      id: crypto.randomUUID(),
      lineNo: i + 1,
      itemId: raw.item_id,
      quantity: qty,
      unitPrice: price,
      supplyAmount: supply,
      taxAmount: tax,
      deliveryDueDate: raw.delivery_due_date || null,
    });
  }

  return {
    lines: validatedLines,
    totalSupply,
    totalTax,
    totalAmount: totalSupply + totalTax,
  };
}

export async function checkPartyCredit(
  client: PoolClient,
  companyId: string,
  partyId: string,
  orderTotal: bigint
): Promise<void> {
  const settingRes = await client.query(
    `SELECT setting_key, value FROM app.company_setting
     WHERE company_id = $1
       AND setting_key IN ($2, 'default_credit_limit')
       AND effective_from <= clock_timestamp()
     ORDER BY (setting_key = $2) DESC, effective_from DESC LIMIT 1`,
    [companyId, `credit_limit_${partyId}`]
  );

  let creditLimit: bigint | null = null;
  if (settingRes.rowCount && settingRes.rowCount > 0) {
    try {
      const raw = settingRes.rows[0].value;
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (parsed !== undefined && parsed !== null) {
        creditLimit = BigInt(parsed);
      }
    } catch {
      // 설정 값 파싱 실패 시 무시
    }
  }

  if (creditLimit !== null) {
    const arRes = await client.query(
      `SELECT COALESCE(SUM(total_amount_krw), 0)::bigint AS uncollected
       FROM app.sales_order
       WHERE company_id = $1 AND party_id = $2 AND status IN ('APPROVED', 'PARTIALLY_FULFILLED')`,
      [companyId, partyId]
    );
    const uncollected = BigInt(arRes.rows[0]?.uncollected || 0);
    if (uncollected + orderTotal > creditLimit) {
      throw new HttpError(400, 'CREDIT_LIMIT_EXCEEDED', '거래처 여신 한도를 초과했습니다');
    }
  }
}
