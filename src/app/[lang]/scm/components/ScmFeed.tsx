'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import SnapScrollContainer from '@/components/common/SnapScrollContainer';
import Footer from '@/components/Footer';
import LogisticsPipelineBoard from '@/components/logistics/LogisticsPipelineBoard';
import TradeLcInfoWidget from '@/components/SCM/TradeLcInfoWidget';
import { ScmDashboardContent } from './ScmDashboardContent';

const TAB_TO_FRAME: Record<string, string> = {
  pipeline: 'scm-pipeline',
  trade: 'scm-trade'
};

export function ScmFeed() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<string | null>(searchParams.get('tab'));

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const currentTab = urlParams.get('tab');
      if (currentTab !== activeTab) {
        setActiveTab(currentTab);
      }
    }
  }, [searchParams]);

  const initialId = useMemo(() => {
    if (activeTab && TAB_TO_FRAME[activeTab]) {
      return TAB_TO_FRAME[activeTab];
    }
    return 'scm-dashboard';
  }, [activeTab]);

  const scmItems = [
    {
      id: 'scm-dashboard',
      path: '/scm',
      content: <ScmDashboardContent />
    },
    {
      id: 'scm-pipeline',
      path: '/scm?tab=pipeline',
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950 p-6"><LogisticsPipelineBoard /></div>
    },
    {
      id: 'scm-trade',
      path: '/scm?tab=trade',
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950 p-4 md:p-8"><TradeLcInfoWidget /></div>
    }
  ];

  const handleSnapChange = (id: string) => {
    const route = id.replace('scm-', '');
    const newUrl = route === 'dashboard' ? '/scm' : `/scm?tab=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

  return (
    <SnapScrollContainer initialId={initialId} onSnapChange={handleSnapChange}>
      {scmItems.map((item) => (
        <section 
          key={item.id} 
          id={item.id} 
          className="w-full h-[100dvh] shrink-0 overflow-hidden" 
          style={{ scrollSnapAlign: 'start', scrollSnapStop: 'always' }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            {item.content}
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>
      ))}
      <section id="scm-footer" className="w-full shrink-0 bg-gray-900" style={{ scrollSnapAlign: 'end' }}>
        <Footer />
      </section>
    </SnapScrollContainer>
  );
}
