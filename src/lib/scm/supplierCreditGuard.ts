/**
 * COBIL-ONE SCM - Supplier Credit Risk Guard & Alarm System
 * Validates NTS business registration status and triggers credit risk alarms for suspended/closed vendors.
 */

export type RiskLevel = 'SAFE' | 'WARNING' | 'CRITICAL';

export interface VendorCreditCheckInput {
  vendorId: string;
  vendorName: string;
  bizNo: string; // 사업자등록번호
  orderAmount?: number; // 발주 예상 금액
}

export interface CreditAlarmPayload {
  alarmId: string;
  title: string;
  message: string;
  riskLevel: RiskLevel;
  vendorName: string;
  bizNo: string;
  b_stt: string; // '계속사업자' | '휴업자' | '폐업자' | '미등록'
  timestamp: string;
}

export interface VendorCreditGuardResult {
  isAllowed: boolean; // 발주/승인 가능 여부 (휴/폐업 시 false)
  riskLevel: RiskLevel;
  statusText: string;
  alarmPayload?: CreditAlarmPayload;
  message: string;
}

export function evaluateSupplierCreditRisk(
  input: VendorCreditCheckInput,
  ntsStatusResult: { b_stt: string; valid: boolean }
): VendorCreditGuardResult {
  const { vendorName, bizNo, orderAmount = 0 } = input;
  const { b_stt, valid } = ntsStatusResult;

  const timestamp = new Date().toISOString();

  if (b_stt === '폐업자') {
    const alarmPayload: CreditAlarmPayload = {
      alarmId: `ALARM-RISK-${Date.now()}`,
      title: '🚨 [부실거래처 위험 경보] 폐업 사업자 발주 시도 차단',
      message: `거래처 [${vendorName}] (사업자번호: ${bizNo})는 국세청 조회 결과 '폐업자' 상태입니다. 신규 발주 및 결제 승인이 즉시 차단되었습니다.`,
      riskLevel: 'CRITICAL',
      vendorName,
      bizNo,
      b_stt,
      timestamp,
    };

    return {
      isAllowed: false,
      riskLevel: 'CRITICAL',
      statusText: '폐업자 (발주 락)',
      alarmPayload,
      message: `[위험 경보] ${vendorName} 거래처가 폐업 상태입니다. 발주가 차단되었습니다.`,
    };
  }

  if (b_stt === '휴업자') {
    const alarmPayload: CreditAlarmPayload = {
      alarmId: `ALARM-WARN-${Date.now()}`,
      title: '⚠️ [거래처 주의 알림] 휴업 사업자 상태 감지',
      message: `거래처 [${vendorName}] (사업자번호: ${bizNo})는 현재 '휴업자' 상태입니다. 정상 납기 이행 여부를 재확인해 주세요.`,
      riskLevel: 'WARNING',
      vendorName,
      bizNo,
      b_stt,
      timestamp,
    };

    return {
      isAllowed: false,
      riskLevel: 'WARNING',
      statusText: '휴업자 (주의 경보)',
      alarmPayload,
      message: `[주의 알림] ${vendorName} 거래처가 휴업 상태입니다. 사전 확인이 필요합니다.`,
    };
  }

  if (!valid || b_stt === '미등록') {
    const alarmPayload: CreditAlarmPayload = {
      alarmId: `ALARM-UNREG-${Date.now()}`,
      title: '⚠️ [거래처 확인 요청] 사업자 상태 미확인',
      message: `거래처 [${vendorName}] (사업자번호: ${bizNo})의 국세청 진위 여부가 확인되지 않았습니다.`,
      riskLevel: 'WARNING',
      vendorName,
      bizNo,
      b_stt: '미등록',
      timestamp,
    };

    return {
      isAllowed: false,
      riskLevel: 'WARNING',
      statusText: '미등록/확인불가',
      alarmPayload,
      message: `[확인 필요] ${vendorName} 거래처 사업자등록번호 진위 확인이 필요합니다.`,
    };
  }

  // 정상 계속사업자
  return {
    isAllowed: true,
    riskLevel: 'SAFE',
    statusText: '정상 (계속사업자)',
    message: `[정상] ${vendorName} 정상 승인 가능한 거래처입니다.`,
  };
}

/**
 * 국세청 OpenAPI 실시간 상태 조회를 통한 거래처 신용 위험 평가
 */
export async function checkVendorCreditLiveWithNts(
  input: VendorCreditCheckInput
): Promise<VendorCreditGuardResult> {
  const { fetchNtsBusinessStatus } = await import('./ntsBusinessApi');
  const ntsRes = await fetchNtsBusinessStatus(input.bizNo);

  if (ntsRes.status_code !== 'OK' || !ntsRes.data || ntsRes.data.length === 0) {
    // API 연결 실패 시 안전 폴백
    return evaluateSupplierCreditRisk(input, {
      b_stt: '미등록',
      valid: false,
    });
  }

  const ntsItem = ntsRes.data[0];
  const b_stt = ntsItem.b_stt || '미등록';
  const valid = b_stt === '계속사업자';

  return evaluateSupplierCreditRisk(input, { b_stt, valid });
}

