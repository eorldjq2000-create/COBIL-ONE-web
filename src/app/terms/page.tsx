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
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제1조 (목적)</h2>
            <p>
              본 약관은 코빌(COBIL) (이하 "회사"라 합니다)가 제공하는 코빌원(COBIL-ONE) 서비스(이하 "서비스"라 합니다) 및 관련 웹/앱 시스템을 이용함에 있어 "회사"와 "이용자"의 권리, 의무 및 책임사항, 기타 필요한 사항을 규정함을 목적으로 합니다.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제2조 (정의)</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>"이용자"란 본 약관에 따라 회사가 제공하는 서비스를 이용하는 회원 및 비회원을 말합니다.</li>
              <li>"회원"이란 회사에 개인정보를 제공하여 이용계약을 체결하고 회원 ID를 부여받은 자를 말합니다.</li>
              <li>"결제"란 회원이 서비스 내 유료 기능을 이용하기 위해 통합 결제창(포트원)을 통한 신용카드, 간편결제(토스페이, 카카오페이 등) 및 실시간 계좌이체 등의 결제 수단을 통해 일정 금액을 회사에 지급하는 행위를 말합니다.</li>
              <li>"사내톡"이란 서비스 내에서 회원 간 또는 조직 내 원활한 소통을 위해 제공되는 자체 텍스트/미디어 메시징 기능을 말합니다.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제3조 (약관의 명시와 개정)</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>회사는 본 약관의 내용을 이용자가 쉽게 알 수 있도록 서비스 초기 화면 또는 회원가입 페이지에 게시합니다.</li>
              <li>회사는 관계법령을 위배하지 않는 범위에서 본 약관을 개정할 수 있으며, 개정 시 적용일자 7일 전(회원에게 불리한 변경의 경우 30일 전)부터 공지합니다.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제4조 (서비스의 제공 및 유료 서비스의 결제)</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>회사는 이용자에게 자체 사내 소통 기능("사내톡")을 포함한 종합 서비스를 제공합니다.</li>
              <li>회원이 서비스 내 유료 기능을 이용하는 경우 대금 결제 수단은 다음 각 호의 방법 중 가능한 방법으로 합니다.
                <ul className="list-[lower-alpha] pl-5 mt-2 space-y-1">
                  <li>포트원(PortOne) 통합 결제창을 통해 연동된 전자지급결제대행(PG) 수단 (신용카드, 간편결제 등)</li>
                  <li>포트원을 통한 실시간 계좌이체 및 가상계좌 입금</li>
                </ul>
              </li>
              <li>회사는 회원의 결제정보가 유출되지 않도록 안전하게 관리하며, 결제 오류 발생 시 성실히 소명하고 조치합니다.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제5조 (유료 서비스의 청약철회 및 중도 해지)</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>결제 후 7일간은 시스템 점검 및 테스트 기간으로 간주하여 위약금을 부과하지 않습니다. 7일 이내에 해지 시 전액 환불됩니다.</li>
              <li>단, 7일 경과 후 시스템 내 최초 데이터 생성 시 실질적 이용으로 간주하며, 이후 중도 해지 시 (사용일수 일할 계산 + 잔여 금액의 10% 위약금)이 차감 후 환불됩니다.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제6조 (사내톡 기능 이용 시 회원의 의무 및 제한)</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>회원은 "사내톡"을 이용함에 있어 음란물, 사기성 정보, 타인의 명예를 훼손하거나 업무를 방해하는 메시지 및 파일을 전송해서는 안 됩니다.</li>
              <li>사내톡 내용의 저작권 및 보안 책임은 대화를 나눈 회원과 해당 조직에 있으며, 회사는 시스템의 안정적 운영 및 관리(서버 유지, 백업 등) 역할만 수행합니다. 단, 범죄 수사 등 법령에 따른 정당한 기관의 요청이 있는 경우 대화 로그가 제공될 수 있습니다.</li>
              <li>회원이 제1항의 의무를 위반하여 타인에게 피해를 입힌 경우, 그에 대한 법적 책임은 회원 본인에게 있으며 회사는 면책됩니다.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-8 mb-4">제7조 (계약해지 및 면책조항)</h2>
            <ul className="list-decimal pl-5 space-y-2">
              <li>회원은 언제든지 회원탈퇴를 신청할 수 있으며, 탈퇴 시 사내톡 데이터 및 결제 정보의 조회 기능은 즉시 정지됩니다. (단, 법령에 따른 보존 데이터 제외)</li>
              <li>회사는 천재지변, 기간통신사업자의 회선 장애, 디도스(DDoS) 공격 등 불가항력적인 사유로 서비스를 제공할 수 없는 경우 책임을 지지 않습니다.</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
