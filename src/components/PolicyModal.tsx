"use client";

import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export type PolicyType = 'terms' | 'privacy' | 'marketing';

interface PolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: PolicyType;
}

// 나중에 대표님이 쉽게 텍스트를 수정하실 수 있도록 상수로 분리해 두었습니다.
export const POLICY_CONTENTS = {
  terms: `서비스 이용약관 (포트원 및 사내톡 기능 반영)

제1조 (목적)
본 약관은 서비스명 또는 회사명이 제공하는 서비스 및 관련 웹/앱 시스템(이하 "서비스")을 이용함에 있어 "회사"와 "이용자"의 권리, 의무 및 책임사항, 기타 필요한 사항을 규정함을 목적으로 합니다.

제2조 (정의)
"이용자"란 본 약관에 따라 회사가 제공하는 서비스를 이용하는 회원 및 비회원을 말합니다.
"회원"이란 회사에 개인정보를 제공하여 이용계약을 체결하고 회원 ID를 부여받은 자를 말합니다.
"결제"란 회원이 서비스 내 유료 기능을 이용하기 위해 통합 결제창(포트원)을 통한 신용카드, 간편결제(토스페이, 카카오페이 등) 및 실시간 계좌이체 등의 결제 수단을 통해 일정 금액을 회사에 지급하는 행위를 말합니다.
"사내톡"이란 서비스 내에서 회원 간 또는 조직 내 원활한 소통을 위해 제공되는 자체 텍스트/미디어 메시징 기능을 말합니다.

제3조 (약관의 명시와 개정)
회사는 본 약관의 내용을 이용자가 쉽게 알 수 있도록 서비스 초기 화면 또는 회원가입 페이지에 게시합니다.
회사는 관계법령을 위배하지 않는 범위에서 본 약관을 개정할 수 있으며, 개정 시 적용일자 7일 전(회원에게 불리한 변경의 경우 30일 전)부터 공지합니다.

제4조 (서비스의 제공 및 유료 서비스의 결제)
회사는 이용자에게 자체 사내 소통 기능("사내톡")을 포함한 종합 서비스를 제공합니다.
회원이 서비스 내 유료 기능을 이용하는 경우 대금 결제 수단은 다음 각 호의 방법 중 가능한 방법으로 합니다.
가. 포트원(PortOne) 결제창을 통한 신용카드, 간편결제, 계좌이체, 가상계좌 등
나. 기타 회사가 별도로 지정한 결제 수단
회사는 회원의 결제정보가 유출되지 않도록 안전하게 관리하며, 결제 오류 발생 시 포트원 및 관련 PG사와 협력하여 성실히 조치합니다.`,

  privacy: `개인정보 수집 및 이용 동의 (필수)

전자상거래법 및 개인정보보호법에 따라 유료 결제 및 사내톡 기능 이용 과정에서 수집하는 개인정보를 안내합니다.

[필수] 개인정보 수집 및 이용 동의

1. 수집 목적 및 항목, 보유 기간
- 회원 가입 및 관리
  * 항목: 이메일 주소, 비밀번호, 닉네임(이름), 프로필 사진, 소속(회사/부서명)
  * 기간: 회원 탈퇴 시 즉시 파기 (단, 아래 법령 기준 항목 제외)
- 사내톡 기능 제공
  * 항목: 대화 상대방 정보, 메시지 내용, 첨부파일 데이터, 접속 로그 및 IP 정보
  * 기간: 회원 탈퇴 시 또는 서비스 종료 시까지
- 유료 서비스 결제 및 환불 처리
  * 항목: 포트원(PortOne) 결제 모듈 연동 및 결제 대행사(PG사)로부터 제공받는 결제 승인 번호, 결제 상태 정보, 계좌 정보 (주민등록번호나 카드번호 원본은 직접 수집하지 않음)
  * 기간: 전자상거래법에 따라 5년간 보관

2. 법령에 따른 개인정보 보유 항목 안내 (중요)
회원탈퇴를 하더라도 아래의 법령 규정에 따라 결제 및 거래 기록은 일정 기간 보관됩니다.
- 계약 또는 청약철회 등에 관한 기록: 5년 (전자상거래법)
- 대금결제 및 재화 등의 공급에 관한 기록: 5년 (전자상거래법)
- 소비자의 불만 또는 분쟁처리에 관한 기록: 3년 (전자상거래법)
- 웹사이트 방문 기록(로그): 3개월 (통신비밀보호법)

3. 동의 거부 권리 고지
귀하는 본 개인정보 수집 및 이용 동의를 거부할 권리가 있습니다. 다만, 필수 항목에 동의하지 않으실 경우 회원가입, 사내톡 이용 및 유료 서비스 결제가 불가능합니다.`,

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
            {titles[type]}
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
            {t('확인')}</button>
        </div>
      </div>
    </div>
  );
}
