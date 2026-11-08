import React from 'react';
import { LanguageProvider } from '@/contexts/LanguageContext';

export default function CallbackLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body><LanguageProvider>{children}</LanguageProvider></body></html>;
}
