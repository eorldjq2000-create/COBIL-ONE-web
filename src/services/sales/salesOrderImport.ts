import crypto from 'crypto';
import { parseRows, type ParsedOrder, type RowError } from './salesOrderImport.parse';
import { SalesService } from '@/services/sales.service';

export interface PreviewOrderSummary {
  key: string;
  clientName: string;
  deliveryDate: string;
  itemCount: number;
  total: number;
}

export interface PreviewResult {
  orders: PreviewOrderSummary[];
  errors: RowError[];
  okCount: number;
  errorCount: number;
}

export interface CommitFailedItem {
  key: string;
  code: string;
}

export interface CommitResult {
  committed: number;
  failed: CommitFailedItem[];
  orderIds: string[];
  errors?: RowError[];
}

interface ResolvedClient {
  id: string;
  name: string;
}

export function uuidFromKey(input: string): string {
  const hash = crypto.createHash('sha256').update(input).digest('hex');
  const chars = hash.slice(0, 32).split('');
  chars[12] = '5';
  chars[16] = ((parseInt(chars[16], 16) & 0x3) | 0x8).toString(16);
  return [
    chars.slice(0, 8).join(''),
    chars.slice(8, 12).join(''),
    chars.slice(12, 16).join(''),
    chars.slice(16, 20).join(''),
    chars.slice(20, 32).join(''),
  ].join('-');
}

async function resolveClients(
  db: any,
  cc: string,
  orders: ParsedOrder[]
): Promise<{ clientMap: Map<string, ResolvedClient>; clientErrors: RowError[] }> {
  const clientMap = new Map<string, ResolvedClient>();
  const clientErrors: RowError[] = [];
  const cache = new Map<string, { client?: ResolvedClient; code?: string; message?: string }>();

  for (const order of orders) {
    const trimmed = order.clientName.trim();
    if (cache.has(trimmed)) {
      const cached = cache.get(trimmed)!;
      if (cached.client) clientMap.set(order.key, cached.client);
      else if (cached.code) {
        clientErrors.push({ row: order.firstRowNumber, key: order.key, code: cached.code, message: cached.message || '' });
      }
      continue;
    }

    const snap = await db.collection('Companies').doc(cc).collection('Clients').where('name', '==', trimmed).get();
    const active = snap.docs.filter((d: any) => {
      const data = typeof d.data === 'function' ? d.data() : d;
      return data.is_deleted !== true && data.status !== 'INACTIVE';
    });

    if (active.length === 0) {
      const err = { code: 'CLIENT_NOT_FOUND', message: '거래처를 찾을 수 없거나 비활성화된 상태입니다.' };
      cache.set(trimmed, err);
      clientErrors.push({ row: order.firstRowNumber, key: order.key, code: err.code, message: err.message });
    } else if (active.length >= 2) {
      const err = { code: 'CLIENT_AMBIGUOUS', message: '동일한 이름의 거래처가 2개 이상 존재합니다.' };
      cache.set(trimmed, err);
      clientErrors.push({ row: order.firstRowNumber, key: order.key, code: err.code, message: err.message });
    } else {
      const doc = active[0];
      const data = typeof doc.data === 'function' ? doc.data() : doc;
      const client: ResolvedClient = { id: doc.id, name: data.name || trimmed };
      cache.set(trimmed, { client });
      clientMap.set(order.key, client);
    }
  }

  return { clientMap, clientErrors };
}

export async function previewSalesOrderImport(db: any, cc: string, raw: Record<string, unknown>[]): Promise<PreviewResult> {
  const { orders: parsedOrders, errors: parseErrors } = parseRows(raw);
  const { clientMap, clientErrors } = await resolveClients(db, cc, parsedOrders);
  const allErrors = [...parseErrors, ...clientErrors].sort((a, b) => a.row - b.row);
  const validOrderSummaries: PreviewOrderSummary[] = [];

  for (const order of parsedOrders) {
    if (clientMap.has(order.key)) {
      const total = order.items.reduce((sum, item) => sum + item.total_price, 0);
      validOrderSummaries.push({
        key: order.key,
        clientName: order.clientName,
        deliveryDate: order.deliveryDate,
        itemCount: order.items.length,
        total,
      });
    }
  }

  return {
    orders: validOrderSummaries,
    errors: allErrors,
    okCount: validOrderSummaries.length,
    errorCount: allErrors.length,
  };
}

export async function commitSalesOrderImport(
  db: any,
  cc: string,
  uid: string,
  userData: any,
  raw: Record<string, unknown>[],
  idempotencyKey: string
): Promise<CommitResult> {
  const { orders: parsedOrders, errors: parseErrors } = parseRows(raw);
  const { clientMap, clientErrors } = await resolveClients(db, cc, parsedOrders);
  const allErrors = [...parseErrors, ...clientErrors].sort((a, b) => a.row - b.row);

  if (allErrors.length > 0) {
    return { committed: 0, failed: [], orderIds: [], errors: allErrors };
  }

  const branchId = userData?.branch || '본사';
  let committed = 0;
  const failed: CommitFailedItem[] = [];
  const orderIds: string[] = [];

  for (const order of parsedOrders) {
    const client = clientMap.get(order.key)!;
    const payload: any = {
      idempotency_key: uuidFromKey(`${idempotencyKey}:${order.key}`),
      client_id: client.id,
      client_name: client.name,
      branch_id: branchId,
      delivery_date: order.deliveryDate,
      items: order.items.map((it) => ({
        item_id: null,
        item_name: it.item_name,
        ...(it.spec ? { spec: it.spec } : {}),
        quantity: it.quantity,
        price: it.price,
        total_price: it.total_price,
      })),
    };
    if (order.memo) payload.memo = order.memo;

    try {
      const orderId = await SalesService.createOrder(cc, payload, uid, userData);
      committed++;
      orderIds.push(orderId);
    } catch (err: any) {
      let code = 'FAILED';
      if (err?.code) code = String(err.code);
      else if (typeof err?.message === 'string' && err.message.includes('Idempotency collision')) {
        code = 'DUPLICATE';
      }
      failed.push({ key: order.key, code });
    }
  }

  return { committed, failed, orderIds };
}
