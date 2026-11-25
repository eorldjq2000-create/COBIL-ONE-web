import { redirect } from 'next/navigation';
import { isLocalInstallMode } from '@/lib/local/localMode';

export default async function BillingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  if (isLocalInstallMode()) {
    const { lang } = await params;
    const safeLang = /^[a-z]{2}(?:-[a-zA-Z]{2})?$/.test(lang) ? lang : 'ko';
    redirect(`/${safeLang}/settings/billing`);
  }
  return children;
}
