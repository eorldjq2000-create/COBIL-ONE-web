"use client";

import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export type PolicyType = 'terms' | 'privacy' | 'marketing';

interface PolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: PolicyType;
}

export const POLICY_CONTENTS = {
  terms: `서비스 이용약관

제1조 (목적)
본 약관은 코빌원이 제공하는 서비스의 이용조건 및 절차, 회사와 회원 간의 권리, 의무 및 책임사항 등을 규정함을 목적으로 합니다.

제2조 (정의)
"이용자"란 본 약관에 따라 회사가 제공하는 서비스를 이용하는 회원 및 비회원을 말합니다.
"회원"이란 회사에 개인정보를 제공하여 이용계약을 체결하고 회원 ID를 부여받은 자를 말합니다.`,

  privacy: `코빌원 (COBIL-ONE) 개인정보처리방침 (개정안)

시행일: 2026년 7월 25일

제1조 (수집 목적 및 항목)
회사는 서비스 제공, 결제 처리, 보안 유지를 위해 최소한의 정보를 수집합니다.
1. 회원 정보: 기업 계정 관리, 결재 라인 제공. (기업 정보, 임직원 이름, 이메일, 직급)
2. 구독 결제: 대금 정산 및 환불. (결제 상태, 거래 내역)
3. 세무 증빙(영수증): 국세기본법 제85조의3에 따른 세무 증빙 자료 보관. (영수증 이미지 및 추출 데이터)

제2조 (수탁자 지위 및 책임)
회사는 고객사가 시스템에 업로드하는 임직원, 거래처, 영수증 증빙 데이터에 대해 '수탁자(Processor)' 지위를 갖습니다. 
수탁받은 데이터는 안전하게 보관하며, 법령의 규정이 없는 한 제3자에게 제공하지 않습니다.

제3조 (외부 위탁 및 국외 이전)
서비스 제공 및 지능형 데이터 분석(AI)을 위해 아래 외부 업체에 데이터 처리를 위탁합니다.
- Cloudflare R2: 이력서 및 영수증 증빙 원본 파일의 암호화 저장 및 프록시 스트리밍.
- 포트원(PortOne): 구독 결제 승인 및 정산 처리.
- OpenAI / Upstage / Google: AI 챗봇 및 RAG(검색 증강 생성) 데이터 분석 (※ 고객사 및 이용자의 데이터는 일회성 추론(Inference) 목적으로만 전송되며, 해당 기업의 AI 모델 학습(Fine-tuning)에는 절대 사용되지 않고 세션 종료 시 즉각 파기됩니다).

제4조 (데이터 보유 및 파기 기간)
법령에 근거하여 다음 기간 동안 데이터를 보관 후 자동 영구 파기합니다.
- 세무 증빙 자료(영수증): 국세기본법 제85조의3에 따라 5년간 보관.
- 대금결제 및 공급 기록: 전자상거래법에 따라 5년간 보관.
- 시스템 에러 로그 및 접속 로그: 수집일로부터 30일 후 자동 영구 파기.

제5조 (안전성 확보 조치)
1. 기술적 조치: HTTPS 암호화 전송, Cloudflare R2 Private 스토리지 완전 격리, 프록시 통제, 감사 로그 적재.
2. 관리적 조치: 개인정보 접근 권한 최소화 및 차단.

제6조 (정보주체의 권리)
정보주체는 언제든지 개인정보 열람, 정정, 삭제 요구 권리를 행사할 수 있습니다. 개인정보보호책임자에게 이메일로 요청 시 지체 없이 조치합니다.

제7조 (책임자 및 문의)
- 개인정보 보호책임자: [보안책임자 이름]
- 이메일: support@cobil.kr

제8조 (방침 변경 고지)
방침 내용 변경 시, 시행 7일 전 서비스 공지사항을 통해 고지합니다.`,

  marketing: `마케팅 정보 수신 동의 (선택)

1. 수집 및 이용 목적
- 신규 서비스(제품) 출시 안내
- 이벤트, 프로모션 안내 및 광고성 정보 제공
- 인구통계학적 특성에 따른 맞춤형 서비스 제공 및 광고 게재

2. 수집 항목
- 이름, 이메일 주소, 휴대전화 번호, 접속 로그

3. 보유 및 이용 기간
- 동의 철회 시 또는 회원 탈퇴 시까지

4. 동의 거부 권리 고지
귀하는 본 선택 항목에 대한 동의를 거부할 수 있으며, 거부하셔도 코빌원의 기본 서비스 이용에는 아무런 제한이 없습니다. 다만 동의를 거부하실 경우 유용한 이벤트 및 혜택 정보를 받으실 수 없습니다.`
};

export default function PolicyModal({ isOpen, onClose, type }: PolicyModalProps) {
  const { t } = useLanguage();
  if (!isOpen) return null;

  const titles = {
    terms: "서비스 이용약관",
    privacy: "개인정보 수집 및 이용 동의",
    marketing: "마케팅 정보 수신 동의"
  };

  const content = POLICY_CONTENTS[type];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 md:p-6 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
            {t(titles[type])}
          </h2>
          <button 
            onClick={onClose}
            className="p-2 text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="p-5 md:p-6 overflow-y-auto whitespace-pre-wrap text-sm md:text-base text-neutral-700 dark:text-neutral-300 leading-relaxed font-mono">
          {content}
        </div>

        <div className="p-5 md:p-6 border-t border-neutral-100 dark:border-neutral-800 shrink-0 bg-neutral-50 dark:bg-neutral-900/50 rounded-b-2xl flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors"
          >
            {t('확인')}
          </button>
        </div>
      </div>
    </div>
  );
}
