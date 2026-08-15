export interface FAQItem {
  keywords: string[];
  question: string;
  answer: string;
}

export const faqData: FAQItem[] = [
  {
    keywords: ["주문", "발주", "추가", "신청", "order"],
    question: "새로운 주문은 어떻게 추가하나요?",
    answer: "주문 관리(Orders) 메뉴에서 우측 상단의 '새 주문 추가' 버튼을 눌러 발주처와 품목을 입력하실 수 있습니다."
  },
  {
    keywords: ["바코드", "스캐너", "카메라", "스캔", "인식"],
    question: "바코드 스캐너는 어떻게 사용하나요?",
    answer: "아이템 관리 테이블이나 재고 등록 화면에서 '바코드 스캔' 아이콘을 누르면 카메라가 활성화되며 바코드를 즉시 인식하여 입력할 수 있습니다."
  },
  {
    keywords: ["결제", "빌링", "청구", "요금", "세금계산서"],
    question: "결제 및 청구 내역은 어디서 보나요?",
    answer: "결제 관리(Billing) 메뉴에서 지난 청구 내역, 결제 상태 및 세금계산서 발행 내역을 한눈에 확인하실 수 있습니다."
  },
  {
    keywords: ["직원", "권한", "스태프", "초대", "가입", "팀원"],
    question: "새로운 직원을 어떻게 초대하나요?",
    answer: "직원 관리(Staff) 메뉴에서 '직원 초대' 버튼을 클릭하고 이메일을 입력하시면, 해당 이메일로 가입 및 권한 부여 링크가 발송됩니다."
  },
  {
    keywords: ["거래처", "클라이언트", "업체", "등록", "고객사"],
    question: "새로운 거래처를 등록하고 싶어요.",
    answer: "거래처 관리(Clients) 메뉴에서 '거래처 추가' 버튼을 통해 사업자 정보와 담당자 연락처를 등록할 수 있습니다."
  },
  {
    keywords: ["알림", "공지", "노티", "메시지"],
    question: "시스템 공지나 알림은 어디서 확인하나요?",
    answer: "우측 상단의 종 모양(알림) 아이콘을 클릭하거나 시스템 공지(System Notices) 메뉴에서 최신 공지사항과 중요 알림을 확인할 수 있습니다."
  }
];

export function findFAQAnswer(input: string): string | null {
  const lowerInput = input.toLowerCase();
  for (const faq of faqData) {
    if (faq.keywords.some((kw) => lowerInput.includes(kw.toLowerCase()))) {
      return faq.answer;
    }
  }
  return null;
}
