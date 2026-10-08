export interface ImportSummary {
  orders?: Array<{
    key: string;
    clientName: string;
    deliveryDate: string;
    itemCount: number;
    total: number;
  }>;
}

export function getImportErrorMessage(code: string, t: (s: string) => string): string {
  switch (code) {
    case 'REQUIRED_FIELD_MISSING':
      return t('필수 입력 항목이 누락되었습니다.');
    case 'INVALID_DELIVERY_DATE':
      return t('납기일 형식이 올바르지 않거나 존재하지 않는 날짜입니다.');
    case 'INVALID_QUANTITY':
      return t('수량은 1 이상의 정수여야 합니다.');
    case 'INVALID_PRICE':
      return t('단가는 0 이상의 정수여야 합니다.');
    case 'ORDER_METADATA_MISMATCH':
      return t('동일한 주문키 내 거래처명 또는 납기일이 일치하지 않습니다.');
    case 'ORDER_ITEMS_LIMIT_EXCEEDED':
      return t('한 주문당 품목 수는 최대 200개까지 가능합니다.');
    case 'ROW_LIMIT_EXCEEDED':
      return t('최대 2,000행까지 가져올 수 있습니다.');
    case 'ORDERS_LIMIT_EXCEEDED':
      return t('주문은 최대 300건까지 가져올 수 있습니다.');
    case 'AMOUNT_OVERFLOW':
      return t('금액 계산 결과가 허용 범위를 초과했습니다.');
    case 'CLIENT_NOT_FOUND':
      return t('거래처를 찾을 수 없거나 비활성화된 상태입니다.');
    case 'CLIENT_AMBIGUOUS':
      return t('동일한 이름의 거래처가 2개 이상 존재합니다.');
    case 'DUPLICATE':
      return t('이미 등록된 중복 주문입니다.');
    case 'CREDIT_LIMIT_EXCEEDED':
      return t('거래처 여신 한도를 초과했습니다.');
    case 'FAILED':
    default:
      return t('수주 등록에 실패했습니다.');
  }
}

export function canCommit(params: {
  preview: ImportSummary | null;
  isSubmitting: boolean;
  errors: Array<unknown>;
}): boolean {
  if (params.isSubmitting) return false;
  if (!params.preview) return false;
  if (params.errors.length > 0) return false;
  const orders = params.preview.orders;
  return Array.isArray(orders) && orders.length > 0;
}

export function formatPrice(amount: number): string {
  return new Intl.NumberFormat('ko-KR').format(amount);
}

export function generateErrorCsv(
  errors: Array<{ row: number; key?: string; code: string }>,
  t: (s: string) => string
): string {
  const header = `${t('행')},${t('주문키')},${t('사유')}\n`;
  const lines = errors.map((e) => {
    const rowStr = String(e.row);
    const keyStr = e.key ? `"${e.key.replace(/"/g, '""')}"` : '""';
    const reasonStr = `"${getImportErrorMessage(e.code, t).replace(/"/g, '""')}"`;
    return `${rowStr},${keyStr},${reasonStr}`;
  });
  return '\uFEFF' + header + lines.join('\n');
}

export function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.URL.revokeObjectURL(url);
}
