"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { BUSINESS_INFO } from "@/lib/legal/businessInfo";
import { getBrand } from "../config/brand";

export default function Footer() {
  const { t } = useLanguage();
  const lang = (useParams()?.lang as string) || "ko";
  const brand = getBrand();

  return (
    <footer className="bg-gray-900 text-gray-400 py-12 text-sm mt-auto">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8 border-b border-gray-800 pb-8">
          <div className="col-span-1 md:col-span-2">
            <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex items-center gap-2 mb-4 w-fit hover:opacity-80 transition-opacity">
              <Image src={brand.assets.logoWhite} alt={brand.name} width={180} height={48} className="h-12 w-auto object-contain" />
            </button>
            <p className="mb-2">{t('상호명:')} {BUSINESS_INFO.companyName}</p>
            <p className="mb-2">{t('대표자명:')} {BUSINESS_INFO.ceoName} | {t('사업자등록번호:')} {BUSINESS_INFO.businessNumber}</p>
            <p className="mb-2">{t('주소:')} {BUSINESS_INFO.address}</p>
            <p>{t('통신판매업신고번호:')} {BUSINESS_INFO.mailOrderReportNumber}</p>
          </div>
          
          <div>
            <h4 className="text-white font-bold mb-4">{t('고객센터')}</h4>
            <p className="mb-2">{t('전화:')} {brand.csPhone || BUSINESS_INFO.customerCenter.phone}</p>
            <p className="mb-2">{t('이메일:')} {brand.csEmail || BUSINESS_INFO.customerCenter.email}</p>
            <p>{t('운영시간:')} {BUSINESS_INFO.customerCenter.operatingHours}</p>
          </div>

          <div>
            <h4 className="text-white font-bold mb-4">{t('정책 및 약관')}</h4>
            <ul className="space-y-2">
              <li><Link href={`/${lang}/terms`} className="hover:text-white transition-colors">{t('이용약관')}</Link></li>
              <li><Link href={`/${lang}/privacy`} className="hover:text-white transition-colors font-bold text-gray-300">{t('개인정보처리방침')}</Link></li>
              <li><Link href={`/${lang}/refund`} className="hover:text-white transition-colors">{t('환불정책')}</Link></li>
            </ul>
          </div>
        </div>
        
        <div className="text-center">
          <p>&copy; {new Date().getFullYear()} {brand.shortName}. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
