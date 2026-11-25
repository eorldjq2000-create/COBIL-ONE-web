import React from 'react';
import { GoogleAnalytics } from '@next/third-parties/google';
import '@/app/globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/contexts/AuthContext';
import { FeatureFlagProvider } from '@/contexts/FeatureFlagContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { DesignModeProvider } from '@/contexts/DesignModeContext';
import MainLayout from '@/components/MainLayout';
import SecurityWrapper from '@/components/SecurityWrapper';
import PrototypeFreeze from '@/components/PrototypeFreeze';
import ErrorLoggingProvider from '@/components/system/ErrorLoggingProvider';
import { CoinConfirmProvider } from '@/contexts/CoinConfirmContext';
import DemoBadge from '@/components/common/DemoBadge';
import ModuleAccessNotice from '@/components/common/ModuleAccessNotice';
import LicenseStatusBanner from '@/components/local/LicenseStatusBanner';
import QueryProvider from '@/lib/providers/QueryProvider';
import { OfflineSyncQueueProvider } from '@/contexts/OfflineSyncQueueContext';
import { GuideTourProvider } from '@/contexts/GuideTourContext';

export default function AppRootShell({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <QueryProvider>
        <ErrorLoggingProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <LanguageProvider>
              <AuthProvider>
                <FeatureFlagProvider>
                  <DesignModeProvider>
                    <CoinConfirmProvider>
                      <SecurityWrapper>
                        <OfflineSyncQueueProvider>
                          <GuideTourProvider>
                            <PrototypeFreeze />
                            <DemoBadge />
                            <ModuleAccessNotice />
                            <LicenseStatusBanner />
                            <MainLayout>
                              {children}
                            </MainLayout>
                          </GuideTourProvider>
                        </OfflineSyncQueueProvider>
                      </SecurityWrapper>
                    </CoinConfirmProvider>
                  </DesignModeProvider>
                </FeatureFlagProvider>
              </AuthProvider>
            </LanguageProvider>
            <Toaster richColors position="top-right" />
          </ThemeProvider>
        </ErrorLoggingProvider>
      </QueryProvider>

      {/* GA4 Script Optimization (Conditional Rendering) */}
      {process.env.NEXT_PUBLIC_GA_ID && <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_ID} />}
    </>
  );
}
