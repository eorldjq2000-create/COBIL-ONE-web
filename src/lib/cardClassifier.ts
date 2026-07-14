/**
 * Card Transaction Automatic Classifier
 * Automatically categorizes merchant names into corresponding general ledger accounts
 */

export interface CardTransaction {
  id: string;
  card_no: string;
  approved_at: string; // YYYY-MM-DD HH:mm:ss
  merchant_name: string;
  amount: number;
  category?: string;
  account_code?: string;
  account_name?: string;
}

export interface AccountMapping {
  code: string;
  name: string;
}

const CATEGORY_RULES = [
  {
    keywords: ['식당', '분식', '돈까스', '고기', '치킨', '피자', '백반', '김밥', '한식', '일식', '중식', '양식', '김밥천국', '카페', '스타벅스', '커피', '베이커리', '빵집', '설빙', '파리바게뜨', '뚜레쥬르', 'GS25', 'CU', '세븐일레븐', '이마트24', '편의점', '식재료', '마트', '푸드'],
    account: { code: '811', name: '복리후생비(식대)' }
  },
  {
    keywords: ['카카오T', '택시', '코레일', 'KTX', '지하철', '버스', '주유', '충전소', '하이패스', '주차장', '쏘카', '대리운전', '티머니', '철도', '항공', '톨게이트'],
    account: { code: '812', name: '여비교통비' }
  },
  {
    keywords: ['다이소', '문구', '오피스', '알파문구', '토너', '잉크', '사무용품', '쿠팡', '인터파크', '소모품', '철물점', '인쇄기', '복사지'],
    account: { code: '822', name: '소모품비' }
  },
  {
    keywords: ['공유오피스', '위워크', '패스트파이브', '리스', '렌탈', '월세', '임대', '창고대여', '보관소'],
    account: { code: '819', name: '지급임차료' }
  },
  {
    keywords: ['구청', '시청', '세무서', '국민건강보험', '국민연금', '과태료', '주민세', '등록세', '취득세', '벌과금', '협회비', '상공회의소'],
    account: { code: '817', name: '세금과공과' }
  },
  {
    keywords: ['교보문고', '영풍문고', '알라딘', '인쇄', '제본', '제책', '복사', '도서', '서적', '신문구독'],
    account: { code: '826', name: '도서인쇄비' }
  },
  {
    keywords: ['구글광고', '네이버광고', '페이스북광고', '인스타그램광고', '당근마켓광고', '배너', '전단지', '홍보', '현수막'],
    account: { code: '830', name: '광고선전비' }
  },
  {
    keywords: ['이체수수료', '송금수수료', '카드수수료', '결제대행수수료', 'PG수수료', '특허등록수수료', '행정대행'],
    account: { code: '831', name: '수수료비용' }
  }
];

export function classifyMerchant(merchantName: string): AccountMapping {
  const normalized = merchantName.toLowerCase().replace(/\s+/g, '');
  
  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (normalized.includes(kw.toLowerCase())) {
        return rule.account;
      }
    }
  }
  
  // Default fallback if no match
  return { code: '850', name: '잡비' };
}
