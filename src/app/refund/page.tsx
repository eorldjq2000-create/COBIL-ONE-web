"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function RefundPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          메인으로 돌아가기
        </Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-8">환불정책</h1>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">1. 결제 취소 및 환불 기준</h2>
            <p>
              코빌(COBIL) (이하 "회사")는 전자상거래 등에서의 소비자보호에 관한 법률 등 관련 법령을 준수하며, 서비스 이용 요금에 대한 환불 정책을 다음과 같이 규정합니다.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">2. 월간 결제 환불</h2>
            <ul className="list-disc pl-5 mt-2 space-y-2">
              <li><strong>결제일로부터 7일 이내:</strong> 서비스를 이용하지 않은 경우 전액 환불이 가능합니다. (단, 결제 후 서비스를 이용한 이력이 있는 경우에는 전액 환불이 제한될 수 있으며, 일할 계산되어 환불됩니다.)</li>
              <li><strong>결제일로부터 7일 경과 후:</strong> 해당 월의 결제 취소는 불가하며, 다음 달 결제부터 해지가 적용됩니다. 잔여 기간에 대한 부분 환불은 제공되지 않습니다.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">3. 환불 신청 방법</h2>
            <p>
              환불을 원하시는 고객은 고객센터를 통해 환불 사유와 함께 접수해 주셔야 합니다.
            </p>
            <div className="mt-2 p-4 bg-gray-50 dark:bg-neutral-800 rounded-lg">
              <p>고객센터: 010-9275-9991 (평일 10시~17시)</p>
              <p>이메일: eorldjq2000@gmail.com</p>
            </div>
            <p className="mt-2">
              환불 처리는 접수일로부터 평일 기준 3~5영업일이 소요될 수 있으며, 결제 수단에 따라 카드사나 PG사의 사정으로 환불이 지연될 수 있습니다.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
