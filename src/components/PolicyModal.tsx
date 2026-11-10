"use client";

import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';
import { LEGAL_CONFIG } from "@/config/legal";
import { DPA_TEXT } from "@/lib/legal/dpaText";

export type PolicyType = 'terms' | 'privacy' | 'marketing' | 'dpa';
interface PolicyModalProps { isOpen: boolean; onClose: () => void; type: PolicyType; }

export const POLICY_CONTENTS = {
  terms: `서비스 이용약관\n\n제1조 (목적)\n본 약관은 ${LEGAL_CONFIG.serviceShortName}이 제공하는 서비스의 이용조건 및 절차, 회사와 회원 간의 권리, 의무 및 책임사항 등을 규정함을 목적으로 합니다.\n\n제2조 (정의)\n\"이용자\"란 본 약관에 따라 회사가 제공하는 서비스를 이용하는 회원 및 비회원을 말합니다.\n\"회원\"이란 회사에 개인정보를 제공하여 이용계약을 체결하고 회원 ID를 부여받은 자를 말합니다.`,

  privacy: `${LEGAL_CONFIG.privacyServiceName} 개인정보 처리방침

시행일: 2026년 10월 4일

제1조 (개인정보의 처리 목적, 수집 항목 및 보유 기간)
회사는 개인정보 보호법 제15조 및 제30조에 따라 정보주체의 동의 또는 법령상 근거에 의거하여 필요 최소한의 개인정보를 수집·처리합니다.

1. 회사가 개인정보처리자로서 수집·처리하는 항목:
- 기업 회원 가입 및 계정 관리 (계약 이행 - 법 제15조 제1항 제4호)
  * 수집 목적: 회원 식별, 기업 계정 관리, 서비스 제공 및 결재 라인 제공
  * 수집 항목: 기업명, 사업자등록번호, 임직원 이름, 이메일 주소, 직급, 비밀번호, 2단계 인증 정보(인증 앱 비밀키는 암호화 저장, 백업 코드), 알림 수신용 기기 토큰, 마케팅 수신 동의 여부 및 일시
  * 보유 및 이용 기간: 회원 탈퇴 시까지 (단, 관계 법령 위반에 따른 수사·조사 진행 중인 경우 해당 종료 시까지)
- 구독 결제 및 정산 (계약 이행 - 법 제15조 제1항 제4호)
  * 수집 목적: 대금 정산, 결제 승인, 환불 처리 및 PG 연동
  * 수집 항목: 결제 상태, 거래 내역, 결제 수단 정보
  * 보유 및 이용 기간: 전자상거래법에 따라 5년간 보관

2. 관계 법령에 따라 보존하는 개인정보:
- 세무 증빙 자료 (영수증 및 정산 내역): 국세기본법 제85조의3에 따라 5년간 보관
- 시스템 운영 로그: 장애 대응 및 보안 목적으로 30일간 보관 후 삭제
- 감사 기록(결재·권한·전표 변경 등 위·변조 방지 기록): 내부 통제 및 분쟁 대응을 위하여 10년간 보관
- 개인정보취급자 시스템 접속기록: 개인정보의 안전성 확보조치 기준에 따라 1년 이상 보관

3. 서비스 이용 과정에서 자동 생성되어 수집되는 항목:
- 수집 항목: IP 주소, 쿠키, 서비스 이용 기록, 접속 로그, 기기 정보
- 쿠키 거부 방법: 브라우저 설정에서 쿠키 저장을 거부할 수 있습니다. 다만 로그인 유지 등 일부 기능 이용이 어려울 수 있습니다.
- 회사는 서비스 오류 분석을 위하여 오류 수집 도구(Sentry)를, 이용 통계 분석을 위하여 Google Analytics(설정된 경우)를 사용합니다.

제2조 (수탁자로서의 개인정보 처리)
회사는 B2B SaaS 서비스 제공과 관련하여 고객사(기업)가 시스템에 업로드하는 임직원, 거래처, 영수증 및 증빙 데이터에 대해 개인정보 보호법 제26조에 따른 수탁자(Processor)의 지위를 갖습니다. 회사는 위탁자인 고객사의 지시 범위 내에서만 데이터를 안전하게 처리·보관하며, 법령에 특별한 규정이 없는 한 고객사의 사전 동의 없이 제3자에게 제공하거나 목적 외로 처리하지 않습니다.

제3조 (개인정보 처리위탁 및 국외 이전)
회사는 원활한 서비스 제공 및 AI 기반 지능형 데이터 분석(RAG)을 위하여 아래와 같이 개인정보 처리를 외부 전문업체에 위탁 및 국외 이전하고 있습니다.

1. Google LLC (Firebase — 인증·데이터베이스·알림 / 데이터베이스: 대한민국 서울 리전, 인증·알림: 미국 등 / https://policies.google.com/privacy)
- 위탁 내용: 회원 인증, 서비스 데이터 저장, 푸시 알림 발송
- 이전 항목: 계정 정보, 서비스 이용 데이터, 알림 수신용 기기 토큰
- 이전 시기 및 방법: 서비스 이용 시 네트워크를 통해 수시 전송
- 보유 기간: 회원 탈퇴 또는 계약 종료 시까지
- 거부 방법 및 효과: 서비스 제공에 필수적인 위탁으로, 거부 시 서비스 이용이 불가능합니다.

2. Vercel Inc. (국외 처리위탁 / 미국 / privacy@vercel.com)
- 위탁 내용: 웹 서비스 호스팅 및 서버 처리
- 이전 항목: 서비스 이용 과정의 요청 정보, 접속 IP
- 이전 시기 및 방법: 서비스 이용 시 네트워크를 통해 수시 전송
- 보유 기간: 처리 즉시 또는 해당 사업자의 로그 보관 정책에 따름
- 거부 방법 및 효과: 서비스 제공에 필수적인 위탁으로, 거부 시 서비스 이용이 불가능합니다.

3. Functional Software, Inc. (Sentry / 국외 처리위탁 / 미국 / privacy@sentry.io)
- 위탁 내용: 서비스 오류 수집 및 분석
- 이전 항목: 오류 발생 시 기술 정보, 사용자 식별자, 접속 IP
- 이전 시기 및 방법: 오류 발생 시 네트워크를 통해 전송
- 보유 기간: 해당 사업자의 데이터 보관 정책에 따름
- 거부 방법 및 효과: 서비스 안정성 확보를 위한 위탁으로, 거부 시 서비스 이용이 제한될 수 있습니다.

4. Upstash, Inc. (국외 처리위탁 / 미국 등 / privacy@upstash.com)
- 위탁 내용: 과도한 요청 차단 및 일시 저장(캐시)
- 이전 항목: 사용자 식별자, 접속 IP
- 이전 시기 및 방법: 서비스 이용 시 네트워크를 통해 수시 전송
- 보유 기간: 수 분~수 시간 단위로 자동 만료
- 거부 방법 및 효과: 보안 목적의 필수 위탁으로, 거부 시 서비스 이용이 불가능합니다.

5. Cloudflare Inc. (국외 처리위탁 및 보관 / 미국 / privacy@cloudflare.com)
- 위탁 내용: 파일 암호화 저장 및 프록시 스트리밍
- 이전 항목: 업로드된 영수증 및 증빙 파일 (HTTPS 전송)
- 이전 시기 및 방법: 해당 기능 사용 시 네트워크를 통해 전송
- 보유 기간: 회원 탈퇴 또는 계약 종료 시 파기
- 거부 방법 및 효과: 고객센터를 통해 서비스 해지 신청 시 국외 이전이 중단되며, 이 경우 서비스 이용이 제한됩니다.

6. 포트원 주식회사 (국내 처리위탁 / support@portone.io)
- 위탁 내용: 구독 결제 승인 및 정산 처리
- 이전 항목: 결제 거래 정보, 정산 데이터
- 보유 기간: 전자상거래법상 5년
- 거부 방법 및 효과: 결제 기능 미사용 시 위탁이 발생하지 않으나, 이 경우 구독 서비스 이용이 불가능합니다.

7. OpenAI, LLC / Google LLC (국외 처리위탁 / 미국 / privacy@openai.com / Google LLC: https://policies.google.com/privacy)
- 위탁 내용: AI 챗봇 응대 및 RAG 분석
- 이전 항목: AI 분석용 입력 질의문, 영수증 텍스트
- 이전 시기 및 방법: 해당 기능 사용 시 네트워크를 통해 전송
- 보유 기간: 각 제공업체의 API 데이터 정책에 따름
- 거부 방법 및 효과: AI 분석 기능 미사용 시 이전이 발생하지 않으나, 이 경우 AI 기반 지능형 분석 서비스 이용이 불가능합니다.

8. 주식회사 업스테이지 (국내 처리위탁 / privacy@upstage.ai)
- 위탁 내용: 문서 OCR 및 지능형 데이터 분석
- 이전 항목: AI 분석용 입력 질의문, 영수증 텍스트
- 보유 기간: 각 제공업체의 API 데이터 정책에 따름
- 거부 방법 및 효과: AI 분석 기능 미사용 시 위탁이 발생하지 않으나, 이 경우 AI 기반 지능형 분석 서비스 이용이 불가능합니다.

9. 헥토데이터 주식회사 (국내 제3자 제공 / CODEF 서비스)
- 위탁·제공 내용: 카드사 연결 및 승인내역 조회 대행
- 이전 항목: 카드사 로그인 아이디, 암호화된 비밀번호, 카드사 코드
- 보유 기간: 조회 처리 후 즉시 파기 (연결 키는 연결 해제 시 즉시 파기)
- 거부 방법 및 효과: 카드사 자동 수집 기능 미사용 시 제공이 발생하지 않으며, 거부 시에도 카드 내역 엑셀 업로드 및 직접 등록 기능은 정상 이용 가능합니다.

DeepL SE (국외 처리위탁 / 독일 / https://www.deepl.com/privacy) 및 네이버클라우드 주식회사 (국내 처리위탁 / CLOVA OCR)
- 위탁 내용: 자동 번역(DeepL), 문서·명함 문자 인식(네이버클라우드)
- 이전 항목: 번역·인식 요청 텍스트 및 이미지
- 이전 시기 및 방법: 해당 기능 사용 시 네트워크를 통해 전송
- 보유 기간: 각 사업자의 API 데이터 정책에 따름
- 거부 방법 및 효과: 해당 기능 미사용 시 이전이 발생하지 않습니다.

[AI 제공업체로의 전송]
OpenAI, Google, Upstage 등 AI 제공업체로 전송되는 데이터는 요청 처리(추론) 목적으로만 전송됩니다. 전송된 데이터의 보관 기간과 모델 학습 이용 여부는 각 제공업체의 API 데이터 정책을 따르며, 회사는 이를 확인할 수 있도록 각 사의 정책 링크를 본 방침에 기재합니다.

제4조 (개인정보의 파기 절차 및 방법)
- 파기 절차: 회사는 개인정보 보유 기간의 경과, 처리 목적 달성 등 개인정보가 불필요하게 되었을 때에는 지체 없이 해당 개인정보를 영구 파기합니다. 단, 다른 법령에 따라 보존하여야 하는 경우에는 별도의 DB로 분리하여 보관합니다.
- 파기 방법: 전자적 파일 형태의 정보는 기록을 복구할 수 없는 방법으로 영구 삭제하며, 종이 인쇄물은 분쇄기로 분쇄하거나 소각하여 파기합니다.
전표(회계 증빙) 및 품질관리(QMS) 첨부자료는 작성일로부터 5년간 무료로 원본 데이터를 보존합니다. 5년 경과 후 별도 연장 신청이 없는 경우, 회사는 해당 데이터를 삭제하지 않고 일반 조회 화면에서만 접근을 제한(잠금)하며, 이용자는 유상 연장을 통해 재열람할 수 있습니다. 세무조사, 감사, 소송 등 법령상 정당한 사유로 열람이 필요한 경우, 대표이사 또는 임원급 이상 권한자가 사유를 기재하고 예외적으로 열람할 수 있으며, 이러한 예외 열람 행위는 변조 불가능한 감사 기록(WORM)으로 별도 보관됩니다.

제5조 (안전성 확보 조치)
회사는 개인정보 보호법 제29조에 따라 다음과 같이 기술적, 관리적, 물리적 안전성 확보 조치를 시행하고 있습니다.
- 기술적 조치: 개인정보 암호화 전송(HTTPS/TLS), Cloudflare R2 Private 스토리지 격리, 접근권한 관리 시스템 운용, 접속기록 위·변조 방지 보관 및 감사 로그 관리.
- 관리적 조치: 개인정보 취급 직원의 최소화, 내부관리계획 수립 및 시행, 전 임직원 대상 정기 개인정보 보호 교육 실시.
- 물리적 조치: 데이터센터 및 자료보관실에 대한 출입 통제 및 잠금장치 운영.

제6조 (정보주체 및 법정대리인의 권리·의무와 행사 방법)
- 정보주체(또는 고객사)는 언제든지 개인정보 열람, 정정, 삭제, 처리정지 요구 권리를 행사할 수 있습니다.
- 권리 행사는 개인정보 보호책임자에게 이메일(${LEGAL_CONFIG.privacyOfficer.email})을 통해 신청할 수 있으며, 회사는 요구를 받은 날로부터 10일 이내에 조치하고 결과를 회신합니다.
- 정보주체가 개인정보의 오류에 대한 정정 및 삭제를 요구한 경우 회사는 정정 또는 삭제를 완료할 때까지 당해 개인정보를 이용하거나 제공하지 않습니다.
- 정보주체는 개인정보 보호법 제35조의2에 따라 본인에 관한 개인정보를 본인 또는 제3자(다른 개인정보처리자 등)에게 전송하여 줄 것을 요구할 수 있습니다. 전송 요구는 개인정보 보호책임자에게 이메일로 신청할 수 있으며, 회사는 법령이 정한 절차와 기간 내에 이를 처리합니다.
- 회사는 만 14세 미만 아동의 회원가입을 받지 않습니다.

제7조 (개인정보 유출 등의 통지·신고)
회사는 개인정보의 분실·도난·유출·위조·변조 또는 훼손(이하 "유출등")이 되었음을 알게 되었을 때에는 개인정보 보호법 제34조에 따라 지체 없이(72시간 이내) 정보주체에게 다음 사항을 알립니다.
1. 유출등이 된 개인정보의 항목
2. 유출등이 된 시점과 그 경위
3. 피해를 최소화하기 위하여 정보주체가 할 수 있는 방법 등에 관한 구체적인 정보
4. 회사의 대응조치 및 피해 구제절차
5. 피해 신고 등을 접수할 수 있는 담당부서 및 연락처
6. 손해배상·법정손해배상 청구 및 분쟁조정 등 정보주체의 법적 권리와 그 행사 방법
또한 1천명 이상의 정보주체에 관한 개인정보, 민감정보 또는 고유식별정보가 유출등이 되거나 외부의 불법적인 접근으로 유출등이 된 경우에는 72시간 이내에 개인정보보호위원회 또는 한국인터넷진흥원에 신고합니다.

제8조 (개인정보 보호책임자 및 권익침해 구제방법)
- 성명: ${LEGAL_CONFIG.privacyOfficer.name} (${LEGAL_CONFIG.privacyOfficer.title})
- 직책: ${LEGAL_CONFIG.privacyOfficer.position}
- 이메일: ${LEGAL_CONFIG.privacyOfficer.email}
- 연락처: ${LEGAL_CONFIG.privacyOfficer.phone}
- 권익침해 구제방법 (피해구제, 상담 신청):
  * 개인정보분쟁조정위원회: (국번없이) 1833-6972 (www.kopico.go.kr)
  * 개인정보침해신고센터: (국번없이) 118 (privacy.kisa.or.kr)
  * 대검찰청 사이버수사과: (국번없이) 1301 (www.spo.go.kr)
  * 경찰청 사이버수사국: (국번없이) 182 (ecrm.police.go.kr)

제9조 (개인정보 처리방침의 변경 및 고지 의무)
본 개인정보 처리방침은 2026년 10월 4일부터 적용됩니다.
내용의 추가, 삭제 및 수정이 있을 시에는 시행 7일 전부터 서비스 공지사항을 통해 고지합니다. 단, 수집하는 개인정보 항목의 변경, 제3자 제공 및 국외 이전 등 이용자의 권리에 중대한 변화가 발생하는 경우에는 시행 최소 30일 전에 공지합니다.`,
  marketing: `마케팅 정보 수신 동의 (선택)\n\n1. 수집 및 이용 목적\n- 신규 서비스(제품) 출시 안내\n- 이벤트, 프로모션 안내 및 광고성 정보 제공\n- 인구통계학적 특성에 따른 맞춤형 서비스 제공 및 광고 게재\n\n2. 수집 항목\n- 이름, 이메일 주소, 휴대전화 번호, 접속 로그\n\n3. 보유 및 이용 기간\n- 동의 철회 시 또는 회원 탈퇴 시까지\n\n4. 동의 거부 권리 고지\n귀하는 본 선택 항목에 대한 동의를 거부할 수 있으며, 거부하셔도 ${LEGAL_CONFIG.serviceShortName}의 기본 서비스 이용에는 아무런 제한이 없습니다. 다만 동의를 거부하실 경우 유용한 이벤트 및 혜택 정보를 받으실 수 없습니다.`,
  dpa: DPA_TEXT,
};

export default function PolicyModal({ isOpen, onClose, type }: PolicyModalProps) {
  const { t } = useLanguage();
  if (!isOpen) return null;

  const titles: Record<PolicyType, string> = {
    terms: "서비스 이용약관",
    privacy: "개인정보 처리방침",
    marketing: "마케팅 정보 수신 동의",
    dpa: "개인정보 처리위탁 약정서",
  };
  const content = POLICY_CONTENTS[type];

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl animate-in zoom-in-95 duration-200">
          <div className="flex items-center justify-between p-5 md:p-6 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">{t(titles[type])}</h2>
            <button onClick={onClose} className="p-2 text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="p-5 md:p-6 overflow-y-auto whitespace-pre-wrap text-sm md:text-base text-neutral-700 dark:text-neutral-300 leading-relaxed font-mono">
            {content}
          </div>
          <div className="p-5 md:p-6 border-t border-neutral-100 dark:border-neutral-800 shrink-0 bg-neutral-50 dark:bg-neutral-900/50 rounded-b-2xl flex justify-end">
            <button onClick={onClose} className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors">
              {t('확인')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}