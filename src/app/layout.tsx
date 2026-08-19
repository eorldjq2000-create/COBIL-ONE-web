import type { Metadata, Viewport } from "next";
import { GoogleAnalytics } from "@next/third-parties/google";
import Script from "next/script";
import "./globals.css";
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

export const metadata: Metadata = {
  title: "코빌원 (COBIL-ONE) - 글로벌 AI 기반 통합 ERP & SCM·MES 솔루션",
  description: "코빌원은 재고/SCM부터 영업, 인사(HR), 재무회계, MES 생산관리까지 기업의 모든 프로세스를 한 번에 관리하는 차세대 AI 통합 ERP 솔루션입니다. 글로벌 스탠다드 B2B SaaS로 비즈니스를 혁신하세요.",
  keywords: ['ERP', '통합 ERP', 'SCM', 'MES', 'HR', '재무회계', 'B2B SaaS', '코빌원', 'COBIL-ONE', 'AI ERP', '물류', '영업', '생산관리'],
  manifest: "/manifest.json",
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
    canonical: 'https://cobil-one.com',
    languages: {
      'ko-KR': 'https://cobil-one.com/ko',
      'en-US': 'https://cobil-one.com/en',
      'ja-JP': 'https://cobil-one.com/ja',
      'zh-CN': 'https://cobil-one.com/zh',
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
