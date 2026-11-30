'use client';

import React from 'react';
import { PortalProvider } from '@/components/portal/PortalContext';
import { PortalLayout } from '@/components/portal/PortalLayout';
import { isLocalInstallMode } from '@/lib/local/localMode';

export default function RootPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (isLocalInstallMode()) {
    return (
      <section role="status" className="max-w-lg mx-auto m-10 rounded-xl border p-6 text-center space-y-2">
        <h2 className="text-lg font-bold">거래처 포털 미지원</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          사내망 로컬 설치판에서는 외부 거래처 포털을 제공하지 않습니다.
        </p>
      </section>
    );
  }
  return (
    <PortalProvider>
      <PortalLayout>{children}</PortalLayout>
    </PortalProvider>
  );
}
