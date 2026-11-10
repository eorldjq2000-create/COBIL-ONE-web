"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

import { withLegalSeller } from "@/lib/legal/sellerText";

export default function RefundContent() {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          {t('메인으로 돌아가기')}</Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{withLegalSeller(t('코빌원(COBIL-ONE) 결제 및 환불정책'))}</h1>
        <p className="text-gray-500 mb-8">{t('시행일: 2026-09-26')}</p>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제1조 (결제 취소 및 당월 중도 환불 불가)')}</h2>
            <p>
              {withLegalSeller(t('코빌원(COBIL-ONE)은 B2B 전용 ERP 솔루션으로서, 신규 고객사에게 14일간의 전체 모듈 무제한 테스트 기간(무료 체험)을 선제적으로 제공합니다.'))}</p>
            <ul className="list-disc pl-5 space-y-2 mt-4">
              <li><strong>{t('청약철회(전액 환불) 조건:')}</strong> {t('결제 후 7일 이내이며 시스템 내 이용 내역(데이터 생성)이 전혀 없는 경우에 한하여 전액 환불이 가능합니다.')}</li>
              <li><strong>{t('중도 환불 및 일할 정산 불가:')}</strong> {t('결제 후 7일이 경과했거나 시스템 사용 이력이 한 건이라도 존재하는 경우, 당월 요금의 중도 환불 및 일할 정산은 전면 불가능합니다.')}</li>
              <li><strong>{t('중도 해지 시 이용 권한:')}</strong> {t('중도 해지 시 당월 결제 주기가 끝나는 날까지 ERP(18대 모듈)를 정상 이용할 수 있으며, 익월 결제일 기점으로 정기 자동 결제 및 라이선스만 소멸됩니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제2조 (가용성 보장 및 SLA 서비스 크레딧 보상 기준표)')}</h2>
            <p>
              {t('회사는 고객사가 안정적으로 비즈니스를 영위할 수 있도록 월 가용률(Uptime) 99.9% 이상을 목표로 인프라를 운영합니다. 회사의 귀책사유로 인하여 서버 장애 등 가용성 목표 미달 사태가 발생할 경우, 현금 전액 환불 대신 아래의 \'SLA 서비스 크레딧\' 구간표에 따라 다음 결제일 요금에서 차감되는 크레딧을 보상으로 지급합니다.')}</p>
            
            <div className="bg-gray-100 dark:bg-neutral-800 p-4 rounded-lg mt-4 font-mono text-sm break-keep overflow-x-auto">
              {t('[월 가용률(Uptime) 산출 공식]')}<br/>
              {t('Uptime(%) = 100 × (1 - (해당 월 장애 시간 누적 분 / 해당 월 총 서비스 제공 시간 분))')}</div>

            <div className="overflow-x-auto mt-4">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('월 가용률(Uptime) 구간')}</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">{t('서비스 크레딧 보상 기준')}</th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-gray-700">
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">{t('99.0% 이상 ~ 99.9% 미만')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('해당 월 이용요금의 10%에 해당하는 서비스 크레딧 지급')}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">{t('95.0% 이상 ~ 99.0% 미만')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('해당 월 이용요금의 25%에 해당하는 서비스 크레딧 지급')}</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">{t('95.0% 미만')}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">{t('해당 월 이용요금의 50%에 해당하는 서비스 크레딧 지급')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제3조 (회사의 채무불이행에 따른 고객의 해지권 캡(Cap))')}</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>{t('제2조의 서비스 크레딧 보상에도 불구하고,')}<strong>{t('연속 3개월 동안 월 가용성이 95.0% 미만인 극단적 장애 사유가 지속')}</strong>{t('될 경우에 한하여, 고객사는 당월 결제 주기 만료를 기다리지 않고 즉시 계약을 해지할 수 있습니다.')}</li>
              <li>{t('다만, 계속적 계약의 장래효 원칙에 따라 이 경우에도 기납부한 과거 이용료에 대한 소급 전액 환불은 불가하며, 오직')}<strong>{t('\'미사용 잔여 선납 이용료\'')}</strong>{t('에 한하여 환급됩니다.')}</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-red-600 dark:text-red-400 mt-8 mb-4">{t('제4조 (고의 및 중과실 예외 단서)')}</h2>
            <div className="p-4 bg-red-50 dark:bg-red-900/10 rounded-lg border border-red-200 dark:border-red-900/30">
              <p className="text-red-800 dark:text-red-300 font-medium">
                {t('단, 본 정책의 손해배상액 책임 제한, 서비스 크레딧 보상 요율 규정은 회사의 고의 또는 중대한 과실로 인하여 발생한 법률상의 직접 손해에 대하여는 적용되지 아니하며, 관련 법령에 따른 통상의 책임 한도가 적용됩니다.')}</p>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제5조 (환불 신청 방법)')}</h2>
            <p>
              {t('환불 또는 서비스 크레딧 보상을 원하시는 고객사는 고객센터를 통해 장애 로그 또는 환불 사유와 함께 접수해 주셔야 합니다.')}</p>
            <div className="mt-2 p-4 bg-gray-50 dark:bg-neutral-800 rounded-lg">
              <p>{withLegalSeller(t('고객센터: 010-9275-9991 (평일 10시~17시)'))}</p>
              <p>{withLegalSeller(t('이메일: eorldjq2000@gmail.com'))}</p>
            </div>
            <p className="mt-2">
              {t('환불 처리는 접수일로부터 평일 기준 3~5영업일이 소요될 수 있으며, 승인된 크레딧은 관리자 검토 후 계정에 즉시 충전됩니다.')}</p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">{t('제6조 (AI 토큰 환불)')}</h2>
            <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mb-3">{t('* 법무 검토 전 초안 — 공개 전 변호사 검토 필요')}</p>
            <ul className="list-decimal pl-5 space-y-2">
              <li>{t('고객사의 대표(관리자 계정)는 서비스의 [설정 › AI] 화면에서 유료 토큰을 구매 건별로 환불 요청할 수 있습니다.')}</li>
              <li>
                {t('환불 금액은 다음과 같습니다.')}
                <ul className="list-none pl-5 mt-2 space-y-1">
                  <li>{t('가. 구매일로부터 7일 이내이고 해당 구매 건의 토큰을 전혀 사용하지 않은 경우: 결제한 금액 전액')}</li>
                  <li>{t('나. 그 밖의 경우: 해당 구매 건에 남은 토큰 수 × 실제 결제 단가(결제 금액 ÷ 구매 토큰 수) × 90%, 원 미만은 버립니다.')}</li>
                </ul>
              </li>
              <li>{t('보너스 토큰, 유효기간이 지난 토큰은 환불되지 않습니다.')}</li>
              <li>{t('환불을 요청한 구매 건의 토큰은 처리가 끝날 때까지 사용할 수 없습니다. 처리 전에는 요청을 취소할 수 있습니다.')}</li>
              <li>{t('회사는 요청을 확인한 뒤 결제한 수단으로 환불(부분 취소)합니다. 카드사·결제대행사 사정에 따라 실제 환입까지 시일이 걸릴 수 있습니다.')}</li>
              <li>{t('이용약관 제10조 제8항의 별도 계약 고객사는 계약에서 정한 환불 조건을 따릅니다.')}</li>
              <li>{t('토큰은 현금으로 인출하거나 다른 고객사에 넘길 수 없으며, 이 조의 환불 외의 방법으로 돈으로 바꿀 수 없습니다.')}</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
