export interface BusinessInfo {
  companyName: string;
  ceoName: string;
  businessNumber: string;
  address: string;
  mailOrderReportNumber: string;
  customerCenter: {
    phone: string;
    email: string;
    operatingHours: string;
  };
}

export const BUSINESS_INFO: BusinessInfo = {
  companyName: '코빌(COBIL)',
  ceoName: '정지우',
  businessNumber: '143-29-02140',
  address: '부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)',
  mailOrderReportNumber: '제 2026-부산사상구-0315 호',
  customerCenter: {
    phone: '010-9275-9991',
    email: 'eorldjq2000@gmail.com',
    operatingHours: '평일 10시~17시 (주말 및 공휴일 휴무)',
  },
};
