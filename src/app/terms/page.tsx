"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          메인으로 돌아가기
        </Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-8">이용약관</h1>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제 1 조 (목적)</h2>
            <p>
              본 약관은 코빌(COBIL) (이하 "회사"라 합니다)가 제공하는 코빌원(COBIL-ONE) 서비스(이하 "서비스"라 합니다)의 이용조건 및 절차, 회사와 회원 간의 권리, 의무 및 책임사항 등을 규정함을 목적으로 합니다.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제 2 조 (회사의 정보)</h2>
            <p>
              1. 상호명: 코빌(COBIL)<br/>
              2. 대표자명: 정지우<br/>
              3. 사업자등록번호: 143-29-02140<br/>
              4. 주소: 부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)<br/>
              5. 고객센터 연락처: 010-9275-9991 (평일 10시~17시)<br/>
              6. 고객센터 이메일: eorldjq2000@gmail.com
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제 3 조 (약관의 효력 및 변경)</h2>
            <p>
              1. 본 약관은 서비스를 이용하고자 하는 모든 회원에 대하여 그 효력을 발생합니다.<br/>
              2. 회사는 사정 변경의 경우와 영업상 중요 사유가 있을 때 약관을 변경할 수 있으며, 변경된 약관은 서비스 화면에 게시하거나 기타의 방법으로 회원에게 공지함으로써 효력이 발생합니다.
            </p>
          </section>

          {/* 추가 약관 내용은 필요시 작성 */}
          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">부칙</h2>
            <p>이 약관은 서비스가 개시되는 날부터 시행합니다.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
