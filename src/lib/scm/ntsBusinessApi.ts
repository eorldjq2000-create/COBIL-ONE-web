/**
 * COBIL-ONE NTS Business Registration Status & Validation Client SDK
 * Integrated with National Tax Service (국세청_사업자등록정보 진위확인 및 상태조회 서비스) via data.go.kr
 */

export interface NtsStatusItem {
  b_no: string;
  b_stt: string; // '계속사업자' | '휴업자' | '폐업자' | '미등록'
  b_stt_cd: string; // '01': 계속사업자, '02': 휴업자, '03': 폐업자
  tax_type: string;
  tax_type_cd: string;
  end_dt?: string;
  utcc_yn?: string;
  tax_type_change_dt?: string;
  invoice_apply_dt?: string;
  rbf_tax_type?: string;
  rbf_tax_type_cd?: string;
}

export interface NtsStatusResponse {
  status_code: string;
  match_cnt?: number;
  request_cnt?: number;
  data?: NtsStatusItem[];
  error?: string;
}

export interface NtsValidateItem {
  b_no: string;
  start_dt: string; // YYYYMMDD
  p_nm: string; // 대표자명
  p_nm2?: string;
  b_nm?: string; // 상호
  corp_no?: string; // 법인등록번호 13자리
  b_sector?: string;
  b_type?: string;
  b_adr?: string;
}

export interface NtsValidateResultItem {
  b_no: string;
  valid: string; // '01': 일치, '02': 불일치 (확인할 수 없음)
  valid_msg: string;
  status?: NtsStatusItem;
}

export interface NtsValidateResponse {
  status_code: string;
  request_cnt?: number;
  valid_cnt?: number;
  data?: NtsValidateResultItem[];
  error?: string;
}

/**
 * 사업자등록 상태조회 (1회 최대 100개)
 * @param b_no 사업자번호 또는 사업자번호 배열
 */
export async function fetchNtsBusinessStatus(b_no: string | string[]): Promise<NtsStatusResponse> {
  try {
    const bizNumbers = Array.isArray(b_no) ? b_no : [b_no];
    const res = await fetch('/api/external-apis/nts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status', b_no: bizNumbers })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: '네트워크 오류' }));
      return { status_code: 'ERROR', error: err.error || `HTTP ${res.status}` };
    }

    return await res.json();
  } catch (error: any) {
    console.error('fetchNtsBusinessStatus Error:', error);
    return { status_code: 'ERROR', error: error.message || '국세청 상태조회 연동 실패' };
  }
}

/**
 * 사업자등록정보 진위확인
 * @param items 진위확인 요청 정보 배열
 */
export async function validateNtsBusiness(items: NtsValidateItem[]): Promise<NtsValidateResponse> {
  try {
    const res = await fetch('/api/external-apis/nts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'validate', businesses: items })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: '네트워크 오류' }));
      return { status_code: 'ERROR', error: err.error || `HTTP ${res.status}` };
    }

    return await res.json();
  } catch (error: any) {
    console.error('validateNtsBusiness Error:', error);
    return { status_code: 'ERROR', error: error.message || '국세청 진위확인 연동 실패' };
  }
}
