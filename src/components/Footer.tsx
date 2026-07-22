"use client";

import Link from "next/link";
import Image from "next/image";
import { useLanguage } from "@/contexts/LanguageContext";

export default function Footer() {
    const { t } = useLanguage();
  return (
    <footer className="bg-gray-900 text-gray-400 py-12 text-sm mt-auto">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8 border-b border-gray-800 pb-8">
          <div className="col-span-1 md:col-span-2">
            <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex items-center gap-2 mb-4 w-fit hover:opacity-80 transition-opacity">
              <Image src="/logo_transparent_white.png" alt="COBIL-ONE" width={180} height={48} className="h-12 w-auto object-contain" />
            </button>
            <p className="mb-2">{t('상호명: 코빌(COBIL)')}</p>
            <p className="mb-2">{t('대표자명: 정지우 | 사업자등록번호: 143-29-02140')}</p>
            <p className="mb-2">{t('주소: 부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)')}</p>
            <p>{t('통신판매업신고번호: 제 2026-부산사상구-0315 호')}</p>
          </div>
          
          <div>
            <h4 className="text-white font-bold mb-4">{t('고객센터')}</h4>
            <p className="mb-2">{t('전화: 010-9275-9991')}</p>
            <p className="mb-2">{t('이메일: eorldjq2000@gmail.com')}</p>
            <p>{t('운영시간: 평일 10시~17시 (주말 및 공휴일 휴무)')}</p>
          </div>

          <div>
            <h4 className="text-white font-bold mb-4">{t('정책 및 약관')}</h4>
            <ul className="space-y-2">
              <li><Link href="/terms" className="hover:text-white transition-colors">{t('이용약관')}</Link></li>
              <li><Link href="/privacy" className="hover:text-white transition-colors font-bold text-gray-300">{t('개인정보처리방침')}</Link></li>
              <li><Link href="/refund" className="hover:text-white transition-colors">{t('환불정책')}</Link></li>
            </ul>
          </div>
        </div>
        
        <div className="text-center">
          <p>&copy; {new Date().getFullYear()} COBIL. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
