'use client';

import React from 'react';
import { PortalProvider } from '@/components/portal/PortalContext';
import { PortalLayout } from '@/components/portal/PortalLayout';

export default function RootPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PortalProvider>
      <PortalLayout>{children}</PortalLayout>
    </PortalProvider>
  );
}
