import type { Metadata, Viewport } from "next";
import { GoogleAnalytics } from "@next/third-parties/google";
import Script from "next/script";
import "./globals.css";
import "@/lib/env";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster } from "sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { FeatureFlagProvider } from "@/contexts/FeatureFlagContext";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { DesignModeProvider } from "@/contexts/DesignModeContext";
import MainLayout from "@/components/MainLayout";
import SecurityWrapper from "@/components/SecurityWrapper";
import PrototypeFreeze from "@/components/PrototypeFreeze";
import ErrorLoggingProvider from "@/components/system/ErrorLoggingProvider";
import { CoinConfirmProvider } from "@/contexts/CoinConfirmContext";
import DemoBadge from "@/components/common/DemoBadge";
import localFont from 'next/font/local';
import QueryProvider from "@/lib/providers/QueryProvider";


import { OfflineSyncQueueProvider } from "@/contexts/OfflineSyncQueueContext";

const chosunGu = localFont({
  src: '../../public/fonts/ChosunGu/ChosunGu.ttf',
  variable: '--font-chosungu',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#030304',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false, // 앱 느낌을 주기 위해 확대/축소 방지
  viewportFit: 'cover', // 노치 영역까지 화면 채우기 핵심!
};

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://cobilone.cobil.kr';

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: "코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션",
    template: "%s | 코빌원 (COBIL-ONE)"
  },
  description: "코빌원은 재고/SCM부터 영업, 인사(HR), 재무회계, MES 생산관리까지 기업의 모든 프로세스를 한 번에 관리하는 차세대 AI 통합 ERP 솔루션입니다. 글로벌 스탠다드 B2B SaaS로 비즈니스를 혁신하세요.",
  keywords: [
    "COBIL-ONE", "코빌원", "ERP", "AI ERP", "통합 ERP", "SCM", "재고관리", "MES", "생산관리",
    "인사관리", "HRM", "회계프로그램", "재무회계", "전자결재", "B2B SaaS", "스마트공장",
    "Enterprise Resource Planning", "Cloud ERP", "Inventory Management"
  ],
  authors: [{ name: "COBIL Team", url: BASE_URL }],
  creator: "COBIL-ONE",
  publisher: "COBIL-ONE",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    alternateLocale: ["en_US", "ja_JP", "zh_CN"],
    url: BASE_URL,
    siteName: "COBIL-ONE",
    title: "코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션",
    description: "차세대 AI 통합 ERP 솔루션 코빌원. 재고, 영업, 인사, 회계, MES를 단 하나의 플랫폼에서.",
    images: [
      {
        url: `${BASE_URL}/logo.png`,
        width: 1200,
        height: 630,
        alt: "COBIL-ONE AI Integrated ERP Platform",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP",
    description: "차세대 AI 통합 ERP 솔루션 코빌원. 글로벌 스탠다드 B2B SaaS.",
    images: [`${BASE_URL}/logo.png`],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '코빌원 (COBIL-ONE)',
  },
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    apple: '/icon-192x192.png',
  },
  alternates: {
    canonical: BASE_URL,
    languages: {
      'ko-KR': `${BASE_URL}/ko`,
      'en-US': `${BASE_URL}/en`,
      'ja-JP': `${BASE_URL}/ja`,
      'zh-CN': `${BASE_URL}/zh`,
    },
  },
  other: {
    google: "notranslate"
  }
};

import { GuideTourProvider } from "@/contexts/GuideTourContext";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" translate="no" className="notranslate" suppressHydrationWarning>
      <head>
        <meta name="google" content="notranslate" />
        <Script src="https://cdn.portone.io/v2/browser-sdk.js" strategy="beforeInteractive" />
      </head>
      <body className={`notranslate font-sans min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-50 antialiased ${chosunGu.variable}`}>
        <QueryProvider>
          <ErrorLoggingProvider>
          <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <AuthProvider>
            <FeatureFlagProvider>
              <LanguageProvider>
                <DesignModeProvider>
                  <CoinConfirmProvider>
                    <SecurityWrapper>
                      <OfflineSyncQueueProvider>
                        <GuideTourProvider>
                          <PrototypeFreeze />
                          <DemoBadge />
                          <MainLayout>
                            {children}
                          </MainLayout>
                        </GuideTourProvider>
                      </OfflineSyncQueueProvider>
                    </SecurityWrapper>
                  </CoinConfirmProvider>
                </DesignModeProvider>
              </LanguageProvider>
            </FeatureFlagProvider>
          </AuthProvider>
          <Toaster richColors position="top-right" />
        </ThemeProvider>
        </ErrorLoggingProvider>
        </QueryProvider>
        
        {/* GA4 Script Optimization (Conditional Rendering) */}
        {process.env.NEXT_PUBLIC_GA_ID && <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_ID} />}
      </body>
    </html>
  );
}
