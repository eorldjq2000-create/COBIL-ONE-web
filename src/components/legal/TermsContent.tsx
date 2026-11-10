"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

import { withLegalSeller } from "@/lib/legal/sellerText";

export default function TermsContent() {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          {t('메인으로 돌아가기')}</Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{withLegalSeller(t('코빌원(COBIL-ONE) 서비스 이용약관'))}</h1>
        <p className="text-gray-500 mb-8">{t('시행일: 2026-09-26')}</p>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제1조 (목적)')}</h2>
            <p>
              {withLegalSeller(t('본 약관은 코빌(COBIL) (이하 "회사"라 합니다)가 제공하는 코빌원(COBIL-ONE) B2B 엔터프라이즈 통합 ERP 서비스(이하 "서비스"라 합니다)를 이용함에 있어 "회사"와 "이용자(고객사)"의 권리, 의무 및 책임사항, 기타 필요한 사항을 규정함을 목적으로 합니다.'))}</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제2조 (정의)')}</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>{t('"서비스"란 회사가 제공하는 인사, 재무, SCM, 전자결재, AI RAG 비서 등 18대 핵심 모듈로 구성된 B2B SaaS(Software as a Service) 기반의 클라우드 ERP 시스템을 말합니다.')}</li>
              <li>{t('"고객사(이용자)"란 본 약관에 동의하고 회사와 서비스 이용계약을 체결하여 서비스를 자사의 업무 목적으로 이용하는 사업자(법인 또는 개인사업자)를 말합니다.')}</li>
              <li>{t('"결제"란 고객사가 서비스 내 유료 모듈을 이용하기 위해 신용카드, 계좌이체 등을 통해 일정 금액의 구독료를 선납하는 행위를 말합니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제3조 (약관의 명시와 개정)')}</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>{t('회사는 본 약관의 내용을 고객사가 쉽게 알 수 있도록 서비스 초기 화면 또는 회원가입 페이지에 게시합니다.')}</li>
              <li>{t('회사는 관계법령을 위배하지 않는 범위에서 본 약관을 개정할 수 있으며, 개정 시 적용일자 7일 전(고객사에게 불리한 변경의 경우 30일 전)부터 공지합니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제4조 (무료 체험 및 유료 서비스의 결제)')}</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>{t('회사는 신규 가입 기업 회원에게 14일간의 무료 체험(Free Trial) 기간을 제공하여 전체 모듈을 테스트할 수 있도록 지원합니다.')}</li>
              <li>{t('체험 기간 종료 후 유료 요금제로 전환하기 전까지, 고객사의 사전에 명시적인 동의가 없는 자동 결제는 절대 발생하지 않으며 안전하게 통제됩니다.')}</li>
              <li>{t('유료 서비스의 대금 결제는 포트원(PortOne) 등 공인된 전자지급결제대행(PG) 수단을 통해 처리됩니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제5조 (청약철회 및 중도 해지)')}</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>{t('회사는 B2B 사업자 간의 계약으로서 14일간의 충분한 무료 체험 기회를 선제적으로 제공하므로, 결제 후 7일이 경과했거나 시스템 내 사용 이력이 한 건이라도 존재하는 경우 당월 요금의 중도 환불 및 일할 정산은 전면 불가합니다.')}</li>
              <li>{t('결제 후 7일 이내이며 어떠한 이용 내역도 존재하지 않는 경우에 한하여 예외적으로 청약철회(전액 환불)가 가능합니다.')}</li>
              <li>{t('고객사가 구독 기간 중 중도 해지를 요청할 경우, 당월 결제 주기가 끝나는 날까지 ERP(18대 모듈)를 정상 이용할 수 있으며, 익월 결제일 기점으로 정기 자동 결제 및 라이선스만 소멸됩니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제6조 (전자결재 서비스의 효력 및 책임)')}</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>{t('서비스 내 \'스마트 결재 라인\'을 통해 승인된 전자문서 및 전자서명은 고객사 내부 규정 및 전자문서법에 따라 종이 서면과 동일한 유효한 효력을 가집니다.')}</li>
              <li>{t('스마트 결재 라인을 통과한 문서의 무결성 보존 및 인프라 구동 상태 보장은 회사의 의무이나, 고객사 내부의 권한 일탈이나 위임 규정 위반으로 발생한 무권한 결재 사건의 실질적인 손해 책임은 전적으로 고객사 자체의 내부 통제 영역에 귀속됩니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제7조 (AI RAG 비서 및 자동화 기능의 면책)')}</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>{t('서비스 내 제공되는 \'AI RAG 비서\' 및 기타 요약/추천 기능은 고객의 업무 편의를 위한 보조 도구입니다. AI의 산출물(환각 현상 포함)에 대한 최종 검토 및 의사결정 책임은 전적으로 이용자(고객사)에게 있습니다.')}</li>
              <li>{t('단, 본 조의 손해배상액 책임 제한 규정은 회사의 고의 또는 중대한 과실로 인하여 발생한 법률상의 직접 손해에 대하여는 적용되지 아니하며, 관련 법령에 따른 통상의 책임 한도가 적용됩니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제8조 (개인정보 수탁자 지위 및 인사/재무 데이터 관리)')}</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>{t('인사, 재무 모듈에 임직원의 민감정보(급여, 주민등록번호 등)를 업로드할 경우 정보주체 동의 획득 책임은 \'개인정보처리자(Controller)\'인 고객사에게 있습니다.')}</li>
              <li>{t('회사는 단순 \'개인정보 수탁자(Processor)\'로서 보안 인프라 유지 의무만을 부담합니다. 회사가 제공하는 회계/재무 대시보드 데이터는 참고용이며, 최종 세무 신고 및 법적 회계 처리의 책임은 고객사에게 있습니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제9조 (SLA 장애 및 다운타임 정의)')}</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li><strong>{t('"가용성(Availability)"')}</strong>{withLegalSeller(t('이란 고객사가 당사의 인증 시스템을 통해 코빌원 서비스에 정상적으로 로그인할 수 있고, 핵심 데이터베이스에 접근이 가능한 상태를 의미합니다.'))}</li>
              <li><strong>{t('"장애(Downtime)"')}</strong>{t('란 가용성 상태가 완전히 박탈된 상태를 말하며, 시스템에 대한 모든 접속 시도가 전면 실패하는 상태를 의미합니다. 단, 다음 각 호의 사유는 장애 시간 산정에서 엄격히 제외됩니다.')}<ul className="list-[lower-alpha] pl-5 mt-2 space-y-1">
                  <li>{t('가. 서비스 내 일부 개별 기능의 오류 및 오작동(부분 오류)')}</li>
                  <li>{t('나. 사전 공지된 인프라 정기 점검 및 유지보수 시간')}</li>
                  <li>{t('다. 고객사의 귀책사유(계정 관리 소홀, 필수 프로그램 임의 삭제, 사내 네트워크 장애 등)')}</li>
                  <li>{t('라. 제3자의 불법 침입(DDoS 등 해킹) 또는 클라우드 인프라 제공사(Vercel, Google Cloud, Cloudflare 등)의 광역적 장애')}</li>
                </ul>
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제10조 (AI 토큰)')}</h2>
            <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mb-3">{t('* 법무 검토 전 초안 — 공개 전 변호사 검토 필요')}</p>
            <ul className="list-decimal pl-5 space-y-2">
              <li>
                {t('"AI 토큰"(이하 "토큰")이란 고객사가 서비스 안의 AI 기능(문서 인식, 요약, 분석 등)과 보관 연장 등 회사가 정한 부가 기능을 이용할 때 차감되는 서비스 이용 단위를 말합니다. 토큰은 다음 두 가지로 구분합니다.')}
                <ul className="list-none pl-5 mt-2 space-y-1">
                  <li>{t('가. "유료 토큰": 고객사가 대금을 결제하고 구매한 토큰')}</li>
                  <li>{t('나. "보너스 토큰": 회원 가입, 이벤트, 보상, 회사의 지급 등으로 대가 없이 제공된 토큰')}</li>
                </ul>
              </li>
              <li>{t('토큰은 해당 고객사의 서비스 이용에만 사용할 수 있으며, 다른 고객사나 제3자에게 양도·대여·판매하거나 현금 또는 다른 지급수단으로 바꿀 수 없습니다. 다만 제3항의 환불은 예외로 합니다.')}</li>
              <li>{t('유료 토큰의 환불은 결제 및 환불정책 제6조에 따릅니다. 보너스 토큰은 환불되지 않습니다.')}</li>
              <li>{t('토큰의 유효기간은 유료 토큰은 구매일로부터 5년, 보너스 토큰은 지급일로부터 1년입니다. 유효기간이 지난 토큰은 소멸합니다.')}</li>
              <li>{t('토큰은 보너스 토큰을 먼저, 같은 종류 안에서는 유효기간이 먼저 끝나는 것부터 차감됩니다.')}</li>
              <li>{t('회사는 토큰의 유효기간이 끝나기 30일 전에 서비스 안의 알림으로 소멸 예정 수량과 날짜를 안내합니다.')}</li>
              <li>{t('시스템 오류 등 회사의 사유로 AI 기능이 완료되지 않은 경우, 차감된 토큰을 원래의 토큰(같은 종류·같은 유효기간)으로 되돌려 드립니다. 되돌릴 토큰의 유효기간이 이미 지났거나 그 토큰이 환불된 경우에는 같은 수량의 보너스 토큰으로 지급합니다.')}</li>
              <li>{t('회사와 별도의 서면 계약(세금계산서 발행 계약 등)을 체결한 고객사의 토큰 유효기간·환불은 그 계약에서 정한 바에 따르며, 계약에서 정하지 않은 사항은 이 조를 따릅니다.')}</li>
              <li>{t('회사는 토큰의 가격, 차감 기준(기능별 차감 수량)을 서비스 화면에 게시합니다. 차감 기준을 고객사에 불리하게 바꾸는 경우 적용일 30일 전에 알립니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제11조 (책임 제한의 예외)')}</h2>
            <p>
              {t('이 약관의 면책 및 책임 제한에 관한 조항은 회사의 고의 또는 중대한 과실로 인한 손해에는 적용되지 않습니다.')}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
