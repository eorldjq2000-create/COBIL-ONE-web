import { validateRecipient } from '@/lib/logistics/issue/recipient';
import type { AllowedCarrierCode } from '@/lib/logistics/parcel/issueInput';

export interface RecipientForm {
  name: string; phone: string; zip: string; address: string; address_detail: string;
}

export interface IssueFormState {
  carrier_code: string;
  recipient: RecipientForm;
  boxes: string;
  size: 'S' | 'M' | 'L';
  weight_kg: string;
  item_name: string;
  fare_type: 'CREDIT' | 'COLLECT';
  memo: string;
}

export interface IssuePayload {
  shipment_id: string;
  carrier_code: AllowedCarrierCode;
  recipient: {
    name: string; phone: string; zip: string; address: string; address_detail?: string;
  };
  parcel: {
    item_name: string; size: 'S' | 'M' | 'L'; weight_kg?: number; fare_type?: 'CREDIT' | 'COLLECT'; memo?: string;
  };
  boxes: number;
}

export function initialIssueForm(input: {
  contract: { carrier_code: string; default_fare_type?: 'CREDIT' | 'COLLECT' } | null;
  recipient: RecipientForm | null;
  items: { item_name?: unknown }[];
  othersSuffix: (n: number) => string;
}): IssueFormState {
  const firstItem = input.items && input.items.length > 0 ? input.items[0] : null;
  const firstName = firstItem && typeof firstItem.item_name === 'string' ? firstItem.item_name : '';
  const suffix = input.items && input.items.length >= 2 ? ` ${input.othersSuffix(input.items.length - 1)}` : '';
  const itemName = `${firstName}${suffix}`.slice(0, 50);

  const defaultFare: 'CREDIT' | 'COLLECT' = input.contract?.default_fare_type === 'COLLECT' ? 'COLLECT' : 'CREDIT';

  return {
    carrier_code: input.contract?.carrier_code || '',
    recipient: input.recipient
      ? {
          name: input.recipient.name || '',
          phone: input.recipient.phone || '',
          zip: input.recipient.zip || '',
          address: input.recipient.address || '',
          address_detail: input.recipient.address_detail || '',
        }
      : { name: '', phone: '', zip: '', address: '', address_detail: '' },
    boxes: '1',
    size: 'S',
    weight_kg: '',
    item_name: itemName,
    fare_type: defaultFare,
    memo: '',
  };
}

const ALLOWED_CODES = new Set<string>(['EPOST', 'CJ', 'HANJIN', 'LOTTE', 'LOGEN']);

export function validateIssueForm(f: IssueFormState): { valid: boolean; errors: Record<string, 'REQUIRED' | 'INVALID'> } {
  const errors: Record<string, 'REQUIRED' | 'INVALID'> = {};

  const recResult = validateRecipient(f.recipient);
  if (!recResult.ok) {
    for (const err of recResult.errors) {
      errors[`recipient.${err.field}`] = err.code === 'REQUIRED' ? 'REQUIRED' : 'INVALID';
    }
  }

  const trimmedItemName = f.item_name.trim();
  if (trimmedItemName.length === 0) {
    errors['item_name'] = 'REQUIRED';
  } else if (trimmedItemName.length > 50) {
    errors['item_name'] = 'INVALID';
  }

  const trimmedBoxes = f.boxes.trim();
  if (!/^(?:[1-9]|10)$/.test(trimmedBoxes)) {
    errors['boxes'] = trimmedBoxes.length === 0 ? 'REQUIRED' : 'INVALID';
  }

  const trimmedWeight = f.weight_kg.trim();
  if (trimmedWeight.length > 0) {
    const numWeight = Number(trimmedWeight);
    if (Number.isNaN(numWeight) || numWeight <= 0 || numWeight > 30) {
      errors['weight_kg'] = 'INVALID';
    }
  }

  if (f.memo.length > 100) {
    errors['memo'] = 'INVALID';
  }

  if (!ALLOWED_CODES.has(f.carrier_code)) {
    errors['carrier_code'] = f.carrier_code.trim().length === 0 ? 'REQUIRED' : 'INVALID';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function buildIssuePayload(shipmentId: string, f: IssueFormState): IssuePayload {
  const recResult = validateRecipient(f.recipient);
  const normalizedRec = recResult.ok
    ? recResult.value
    : {
        name: f.recipient.name.trim(),
        phone: f.recipient.phone.replace(/[\s-]+/g, ''),
        zip: f.recipient.zip.trim(),
        address: f.recipient.address.trim(),
        address_detail: f.recipient.address_detail?.trim() || undefined,
      };

  const recipientPayload: {
    name: string; phone: string; zip: string; address: string; address_detail?: string;
  } = {
    name: normalizedRec.name,
    phone: normalizedRec.phone,
    zip: normalizedRec.zip,
    address: normalizedRec.address,
    ...(normalizedRec.address_detail?.trim() ? { address_detail: normalizedRec.address_detail.trim() } : {}),
  };

  const parcelPayload: {
    item_name: string; size: 'S' | 'M' | 'L'; weight_kg?: number; fare_type?: 'CREDIT' | 'COLLECT'; memo?: string;
  } = {
    item_name: f.item_name.trim(),
    size: f.size,
    ...(f.fare_type ? { fare_type: f.fare_type } : {}),
    ...(f.weight_kg.trim() ? { weight_kg: Number(f.weight_kg) } : {}),
    ...(f.memo.trim() ? { memo: f.memo.trim() } : {}),
  };

  return {
    shipment_id: shipmentId,
    carrier_code: f.carrier_code as AllowedCarrierCode,
    recipient: recipientPayload,
    parcel: parcelPayload,
    boxes: Number(f.boxes),
  };
}

export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function issueErrorText(code: string | null | undefined, t: (k: string) => string): string {
  switch (code) {
    case 'INSUFFICIENT_COINS': return t('코인이 부족합니다.');
    case 'INVALID_STATUS': return t('현재 출하 상태에서는 송장을 발행할 수 없습니다.');
    case 'MAX_WAYBILLS_EXCEEDED': return t('송장은 출하 1건에 최대 20개까지 발행할 수 있습니다.');
    case 'CONTRACT_NOT_APPROVED': return t('승인된 택배 계약이 아닙니다.');
    case 'PARCEL_ISSUE_PAUSED': return t('택배 송장 발행이 일시 중지되었습니다.');
    case 'PARCEL_PROVIDER_OFF':
    case 'PROVIDER_OFF': return t('택배 발행 연결 준비 중입니다. 직접 입력을 쓰세요.');
    case 'ISSUE_UNRESOLVED': return t('발행 결과 확인 중인 건이 있습니다. 정리된 뒤 다시 발행하세요.');
    case 'CONTRACT_BUSY': return t('이 택배사의 진행 중인 발행 건이 너무 많습니다. 잠시 후 다시 시도하세요.');
    case 'RATE_LIMITED': return t('요청이 너무 많습니다. 잠시 후 다시 시도하세요.');
    case 'PARCEL_FORBIDDEN': return t('택배 송장 발행 권한이 없습니다.');
    case 'INVALID_INPUT': return t('입력값을 확인하세요.');
    case 'IDEMPOTENCY_KEY_REUSED': return t('이전 요청과 내용이 달라 처리할 수 없습니다. 화면을 닫고 다시 여세요.');
    case 'SHIPMENT_NOT_FOUND':
    case 'BRANCH_MISMATCH':
    case 'NOT_FOUND': return t('출하 문서를 찾을 수 없습니다.');
    case 'CANCEL_REJECTED': return t('택배사가 이미 가져갔습니다. 반품으로 처리하세요.');
    case 'RECIPIENT_INVALID': return t('받는 사람 정보를 업체가 확인하지 못했습니다.');
    case 'VENDOR_REJECTED': return t('업체에서 발행을 거부했습니다.');
    case 'VENDOR_ERROR': return t('업체 오류가 발생했습니다.');
    case 'BUDGET': return t('시간이 초과되어 발행하지 못했습니다.');
    default: return t('처리하지 못했습니다. 잠시 후 다시 시도하세요.');
  }
}

export function recipientSourceHint(source: string | null | undefined, t: (k: string) => string): string | null {
  switch (source) {
    case 'LAST_ISSUE': return t('지난번 이 거래처 배송지');
    case 'CLIENT': return t('거래처에 등록된 주소');
    case 'QUOTATION': return t('견적서의 배송지');
    default: return null;
  }
}
