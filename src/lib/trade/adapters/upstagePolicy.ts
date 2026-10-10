// Upstage 약관(데이터 처리 국가·보존 기간·학습 제외)을 사장님이 확인하기 전 임시값 —
// 확인 뒤 값과 provisional:false 로 교체하고, isTradeDocReady 를 켜기 전 확인 항목(설계 12-1 T-7·T-9)에 올린다.
export const UPSTAGE_DATA_POLICY = {
  provisional: true,
  processing_country: 'UNCONFIRMED',
  retention_days: null,
} as const;

export const UPSTAGE_TERMS_VERIFIED = false as const;
