"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          메인으로 돌아가기
        </Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-8">개인정보처리방침</h1>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">개인정보 수집 및 이용 동의 (필수)</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 border border-gray-200 dark:border-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">수집 목적</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">수집 항목</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">보유 및 이용 기간</th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-gray-700">
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">회원 가입 및 관리</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">이메일 주소, 비밀번호, 닉네임(이름), 프로필 사진, 소속(회사/부서명)</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">회원 탈퇴 시 즉시 파기<br/>(단, 아래 법령 기준 항목 제외)</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">사내톡 기능 제공</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">대화 상대방 정보, 메시지 내용, 첨부파일 데이터, 접속 로그 및 IP 정보</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">회원 탈퇴 시 또는 서비스 종료 시까지</td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-white">유료 서비스 결제 및 환불 처리</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">포트원(PortOne) 결제 모듈 연동 및 결제 대행사(PG사)로부터 제공받는 결제 승인 번호, 결제 상태 정보, 계좌 정보 (주민등록번호나 카드번호 원본은 직접 수집하지 않음)</td>
                    <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">전자상거래법에 따라 5년간 보관</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">법령에 따른 개인정보 보유 항목 안내 (중요)</h2>
            <p className="mb-4">회원탈퇴를 하더라도 아래의 법령 규정에 따라 결제 및 거래 기록은 일정 기간 보관됩니다.</p>
            <ul className="list-disc pl-5 mt-2 space-y-2">
              <li><strong>계약 또는 청약철회 등에 관한 기록:</strong> 5년 (전자상거래법)</li>
              <li><strong>대금결제 및 재화 등의 공급에 관한 기록:</strong> 5년 (전자상거래법)</li>
              <li><strong>소비자의 불만 또는 분쟁처리에 관한 기록:</strong> 3년 (전자상거래법)</li>
              <li><strong>웹사이트 방문 기록(로그):</strong> 3개월 (통신비밀보호법)</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">동의 거부 권리 고지</h2>
            <p>
              귀하는 본 개인정보 수집 및 이용 동의를 거부할 권리가 있습니다. 다만, 필수 항목에 동의하지 않으실 경우 회원가입, 사내톡 이용 및 유료 서비스 결제가 불가능합니다.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
