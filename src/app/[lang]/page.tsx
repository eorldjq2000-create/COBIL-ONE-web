import React from 'react';
import { Metadata } from 'next';
import { generateLocalizedMetadata } from '@/lib/seo/metadata';
import JsonLd from '@/components/seo/JsonLd';
import LandingV2 from '@/components/landing-v2/LandingV2';

interface PageProps {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const resolvedParams = await params;
  return generateLocalizedMetadata(resolvedParams.lang, '');
}

const MOTION_SAFE_SCRIPT = `
(function() {
  try {
    var el = document.documentElement;
    el.setAttribute('data-landing-motion', 'pending');
    var timer = setTimeout(function() {
      el.setAttribute('data-landing-motion', 'ready');
    }, 2400);
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        if (document.getAnimations && document.getAnimations().length === 0) {
          clearTimeout(timer);
          el.setAttribute('data-landing-motion', 'ready');
        }
      });
    });
  } catch (e) {
    document.documentElement.setAttribute('data-landing-motion', 'ready');
  }
})();
`.trim();

export default async function Page({ params }: PageProps) {
  const resolvedParams = await params;
  const lang = resolvedParams.lang || 'ko';

  return (
    <>
      <script
        id="landing-motion-failsafe"
        dangerouslySetInnerHTML={{ __html: MOTION_SAFE_SCRIPT }}
      />
      <JsonLd lang={lang} />
      <main>
        <LandingV2 lang={lang} />
      </main>
    </>
  );
}
