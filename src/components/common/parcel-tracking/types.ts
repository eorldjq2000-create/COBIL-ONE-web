export const OFFICIAL_TRACKING_URLS: Record<string, (invoice: string) => string> = {
  cjlogistics: (inv) => `https://www.cjlogistics.com/ko/tool/parcel/tracking?params=${inv}`,
  epost: (inv) => `https://service.epost.go.kr/trace.RetrieveRegiPrclDeliv.postal?sid1=${inv}`,
  lotte: (inv) => `https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo=${inv}`,
  hanjin: (inv) => `https://www.hanjin.com/kor/CMS/DeliveryMgr/ReachResult.do?mCode=MN038&schIng=Y&wblnumText2=${inv}`,
  logen: (inv) => `https://www.ilogen.com/web/personal/trace/${inv}`,
  dhl: (inv) => `https://www.dhl.com/kr-ko/home/tracking/tracking-express.html?submit=1&tracking-id=${inv}`,
  fedex: (inv) => `https://www.fedex.com/fedextrack/?trknbr=${inv}`,
};

export interface ParcelTrackingModalProps {
  lang?: string;
  initialInvoice?: string;
  onClose?: () => void;
  poId?: string;
  itemId?: string;
  company_code?: string;
  itemName?: string;
  quantity?: number;
  warehouseId?: string;
}

export const trackingTexts = {
  ko: {
    title: '실시간 물류 배송 추적',
    invoicePlaceholder: '운송장 번호 입력',
    courierCj: 'CJ대한통운',
    courierPost: '우체국택배',
    courierLotte: '롯데택배',
    courierHanjin: '한진택배',
    courierLogen: '로젠택배',
    courierDhl: 'DHL Express',
    courierFedex: 'FedEx Express',
    btnSearch: '추적',
    receiver: '수령인',
    status: '배송 상태',
    delivered: '배달 완료',
    inTransit: '배송 중',
    syncOk: '실시간 동기화',
    syncDelayed: '일시적 캐시 사용',
    mockActive: 'Mock 데이터 사용 중',
    close: '닫기',
    officialSiteBtn: '공식 택배사 조회 페이지 열기 ↗',
    manualConfirmBtn: '입고 확인 (수동)',
    confirmSuccess: '입고 처리가 완료되었습니다.',
  },
  en: {
    title: 'Real-time Parcel Tracking',
    invoicePlaceholder: 'Enter Waybill / Invoice No',
    courierCj: 'CJ Logistics',
    courierPost: 'Korea Post',
    courierLotte: 'Lotte Global',
    courierHanjin: 'Hanjin Express',
    courierLogen: 'Logen Express',
    courierDhl: 'DHL Express',
    courierFedex: 'FedEx Express',
    btnSearch: 'Track',
    receiver: 'Recipient',
    status: 'Status',
    delivered: 'Delivered',
    inTransit: 'In Transit',
    syncOk: 'Real-time Synced',
    syncDelayed: 'Serving Cache',
    mockActive: 'Serving Mock Data',
    close: 'Close',
    officialSiteBtn: 'Open Carrier Tracking Site ↗',
    manualConfirmBtn: 'Confirm Goods Receipt (Manual)',
    confirmSuccess: 'Goods receipt confirmed successfully.',
  },
};
