"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function RefundPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          메인으로 돌아가기
        </Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">코빌원(COBIL-ONE) 결제 및 환불정책</h1>
        <p className="text-gray-500 mb-8">시행일: 2026년 7월 21일</p>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제1조 (결제 취소 및 중도 해지 위약금)</h2>
            <p>
              코빌원(COBIL-ONE)은 B2B 전용 ERP 솔루션으로서, 신규 고객사에게 14일간의 전체 모듈 무제한 테스트 기간(무료 체험)을 선제적으로 제공합니다.
            </p>
            <ul className="list-disc pl-5 space-y-2 mt-4">
              <li><strong>단순 변심 제한:</strong> 14일 무료 체험 기간 제공에 따라, 유료 요금제 전환 결제 이후에는 원칙적으로 단순 변심에 의한 청약철회(전액 환불)가 불가합니다.</li>
              <li><strong>중도 해지 및 위약금:</strong> 유료 결제 후 고객사의 귀책 또는 변심으로 계약을 중도 해지하는 경우, 이용약관 제5조에 의거하여 아래 산식에 따라 위약금을 공제한 후 환불됩니다.
                <div className="bg-gray-100 dark:bg-neutral-800 p-4 rounded-lg mt-2 font-mono text-sm break-keep">
                  환불 금액 = 잔여 선납 이용료 - 위약금<br/>
                  위약금 = 잔여 선납 이용료 × 10%<br/>
                  *잔여 선납 이용료 = 총 선납금액 × (남은 이용일수 / 전체 계약일수)
                </div>
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제2조 (가용성 보장 및 SLA 서비스 크레딧 보상 기준표)</h2>
            <p>
              회사는 고객사가 안정적으로 비즈니스를 영위할 수 있도록 월 가용률(Uptime) 99.9% 이상을 목표로 인프라를 운영합니다. 회사의 귀책사유로 인하여 서버 장애 등 가용성 목표 미달 사태가 발생할 경우, 현금 전액 환불 대신 아래의 'SLA 서비스 크레딧' 구간표에 따라 다음 결제일 요금에서 차감되는 크레딧을 보상으로 지급합니다.
            </p>
            
            <div className="bg-gray-100 dark:bg-neutral-800 p-4 rounded-lg mt-4 font-mono text-sm break-keep overflow-x-auto">
              [월 가용률(Uptime) 산출 공식]<br/>
              Uptime(%) = 100 × (1 - (해당 월 장애 시간 누적 분 / 해당 월 총 서비스 제공 시간 분))
            </div>

            <div className="overflow-x-auto mt-4">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">월 가용률(Uptime) 구간</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">서비스 크레딧 보상 기준</th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-gray-700">
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">99.0% 이상 ~ 99.9% 미만</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">해당 월 이용요금의 10%에 해당하는 서비스 크레딧 지급</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">95.0% 이상 ~ 99.0% 미만</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">해당 월 이용요금의 25%에 해당하는 서비스 크레딧 지급</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">95.0% 미만</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">해당 월 이용요금의 50%에 해당하는 서비스 크레딧 지급</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제3조 (회사의 채무불이행에 따른 고객의 해지권 캡(Cap))</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>제2조의 서비스 크레딧 보상에도 불구하고, <strong>연속 3개월 동안 월 가용성이 95.0% 미만인 극단적 장애 사유가 지속</strong>될 경우에 한하여, 고객사는 제1조의 위약금 공제 없이 즉시 계약을 해지할 수 있습니다.</li>
              <li>다만, 계속적 계약의 장래효 원칙에 따라 이 경우에도 기납부한 과거 이용료에 대한 소급 전액 환불은 불가하며, 오직 <strong>'미사용 잔여 선납 이용료'</strong>에 한하여 환급됩니다.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-red-600 dark:text-red-400 mt-8 mb-4">제4조 (고의 및 중과실 예외 단서)</h2>
            <div className="p-4 bg-red-50 dark:bg-red-900/10 rounded-lg border border-red-200 dark:border-red-900/30">
              <p className="text-red-800 dark:text-red-300 font-medium">
                단, 본 정책의 손해배상액 책임 제한, 서비스 크레딧 보상 요율 및 위약금 규정은 회사의 고의 또는 중대한 과실로 인하여 발생한 법률상의 직접 손해에 대하여는 적용되지 아니하며, 관련 법령에 따른 통상의 책임 한도가 적용됩니다.
              </p>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제5조 (환불 신청 방법)</h2>
            <p>
              환불 또는 서비스 크레딧 보상을 원하시는 고객사는 고객센터를 통해 장애 로그 또는 환불 사유와 함께 접수해 주셔야 합니다.
            </p>
            <div className="mt-2 p-4 bg-gray-50 dark:bg-neutral-800 rounded-lg">
              <p>고객센터: 010-9275-9991 (평일 10시~17시)</p>
              <p>이메일: eorldjq2000@gmail.com</p>
            </div>
            <p className="mt-2">
              환불 처리는 접수일로부터 평일 기준 3~5영업일이 소요될 수 있으며, 승인된 크레딧은 관리자 검토 후 계정에 즉시 충전됩니다.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
