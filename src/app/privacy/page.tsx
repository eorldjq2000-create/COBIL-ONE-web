"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function PrivacyPage() {
    const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          {t('메인으로 돌아가기')}</Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{t('코빌원(COBIL-ONE) 개인정보처리방침')}</h1>
        <p className="text-gray-500 mb-8">{t('시행일: 2026년 7월 21일')}</p>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제1조 (개인정보 수집 및 이용 목적)')}</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('수집 목적')}</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('수집 항목')}</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('보유 및 이용 기간')}</th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-gray-700">
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">{t('ERP 모듈 통합 제공')}<br/>{t('(인사/급여, 재무, 결재 등)')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('기업 정보, 임직원 이메일, 이름, 직급, 부서명, 결재 라인 이력 등')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('회원 탈퇴 시 즉시 파기')}<br/>{t('(단, 법령 규정 항목 제외)')}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">{t('고객사 수탁 데이터 보호')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('고객사가 입력하는 인사 고유식별정보, 재무 원천 데이터, 영업 이력 등 일체')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('서비스 해지 시 고객사 요청에 따라 파기')}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">{t('구독 결제 및 환불 처리')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('포트원(PortOne) 연동 결제 승인 번호, 결제 상태 정보')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('전자상거래법에 따라 5년간 보관')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제2조 (개인정보 수탁자 지위 및 책임)')}</h2>
            <p>
              {t('회사는 B2B ERP 클라우드 서비스를 제공하는 주체로서, 고객사(가입 기업)가 시스템(인사, 재무 모듈 등)에 직접 업로드하는 임직원 및 거래처의 개인정보를 단순히 위탁받아 처리하는')}<strong>{t('\'개인정보 수탁자(Processor)\'')}</strong>{t('의 지위를 가집니다. 고객사는')}<strong>{t('\'개인정보처리자(Controller)\'')}</strong>{t('로서 해당 정보를 시스템에 업로드하기 전 소속 임직원 등으로부터 적법한 수집 및 위탁 동의를 획득할 법적 책임이 있습니다. 회사는 수탁받은 데이터를 안전하게 보관할 보안 인프라 유지 의무를 다하며, 고객사의 명시적 지시 없이 이를 열람하거나 제3자에게 제공하지 않습니다.')}</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제3조 (무료 체험 이탈 고객 데이터의 보존 및 파기)')}</h2>
            <p>
              {t('14일 무료 체험 기간이 만료된 후 유료 결제로 전환하지 않은 고객사의 방대한 B2B 데이터(인사, 재무 등)는, 데이터 복구 및 유예 목적을 위한 양 당사자 간의 합법적 사전 합의에 따라')}<strong>{t('체험 만료일로부터 30일간 유예 보관(읽기 전용 상태)')}</strong>{t('됩니다.')}</p>
            <p className="mt-2 text-red-600 dark:text-red-400 font-medium">
              {t('30일의 백업 유예 기간이 끝난 시점으로부터, 회사는 개인정보 보호법 제21조에 의거하여 "지체 없이(5일 이내)" 해당 기업의 모든 수탁 데이터를 복구 불가능한 방법으로 영구 파기합니다.')}</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제4조 (법령에 따른 개인정보 보유 항목 안내)')}</h2>
            <p className="mb-4">{t('회원탈퇴를 하거나 데이터가 파기되더라도, 아래의 법령 규정에 따라 결제 및 거래 관련 필수 로그는 일정 기간 별도 보관됩니다.')}</p>
            <ul className="list-disc pl-5 mt-2 space-y-2">
              <li><strong>{t('계약 또는 청약철회 등에 관한 기록:')}</strong> {t('5년 (전자상거래법)')}</li>
              <li><strong>{t('대금결제 및 재화 등의 공급에 관한 기록:')}</strong> {t('5년 (전자상거래법)')}</li>
              <li><strong>{t('소비자의 불만 또는 분쟁처리에 관한 기록:')}</strong> {t('3년 (전자상거래법)')}</li>
              <li><strong>{t('웹사이트 접속 방문 기록(로그):')}</strong> {t('3개월 (통신비밀보호법)')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제5조 (채용 지원자 개인정보 처리 및 파기)')}</h2>
            <p className="mb-4">{t('본 플랫폼을 통해 입사 지원을 하는 구직자(지원자)의 개인정보는 다음의 정책에 따라 엄격히 관리 및 파기됩니다.')}</p>
            <ul className="list-disc pl-5 mt-2 space-y-2">
              <li><strong>{t('1. 수집 목적:')}</strong> {t('[필수] 채용 전형 진행, 본인 확인 / [선택] 향후 상시 채용(인재풀) 인력 검토')}</li>
              <li><strong>{t('2. 수집 항목:')}</strong> {t('성명, 연락처, 이메일, 이력서 및 기타 지원서 기재 항목')}</li>
              <li><strong>{t('3. 보유 및 파기 기간:')}</strong>
                <ul className="list-circle pl-5 mt-1 space-y-1 text-sm text-gray-600 dark:text-gray-400">
                  <li>{t('[필수 동의자] 불합격 확정 등 채용 전형 종료 후 5일 이내 영구 파기')}</li>
                  <li>{t('[선택 동의자] 인재풀 활용 동의 시, 불합격 확정일로부터 6개월(180일)간 보관 후 영구 파기')}</li>
                </ul>
              </li>
              <li><strong>{t('4. 동의 거부 권리:')}</strong> {t('지원자는 필수 요건 외 선택 항목의 수집을 거부할 권리가 있으며, 거부 시에도 채용상의 불이익은 발생하지 않습니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제6조 (자동으로 생성·수집되는 개인정보 항목)')}</h2>
            <p className="mb-4">{t('서비스 이용 과정에서 시스템 장애 추적, 서비스 안정성 확보 및 버그 수정을 목적으로 아래와 같은 정보가 자동으로 생성되어 수집될 수 있습니다.')}</p>
            <ul className="list-disc pl-5 mt-2 space-y-2">
              <li><strong>{t('수집 항목:')}</strong> {t('접속 IP 주소, 브라우저 및 OS 정보, 오류 발생 기록(Error Stack)')}</li>
              <li><strong>{t('수집 목적:')}</strong> {t('시스템 장애 추적, 서비스 안정성 확보 및 버그 수정')}</li>
              <li><strong>{t('보유 기간:')}</strong> {t('발생일로부터 30일 후 자동 영구 파기')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제7조 (동의 거부 권리 고지)')}</h2>
            <p>
              {t('귀사(고객사)는 본 개인정보 수집 및 위탁 처리 방침에 대한 동의를 거부할 권리가 있습니다. 다만, 필수 동의를 거부하실 경우 ERP 서비스 가입 및 기능 이용이 불가능합니다.')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
