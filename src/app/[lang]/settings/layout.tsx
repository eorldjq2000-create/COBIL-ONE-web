import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import RoleGuard from "@/components/common/RoleGuard";

const SESSION_COOKIE_NAMES = [
  "cobil_auth_token",
  "session",
  "session_token",
  "next-auth.session-token",
] as const;

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const safeLang = /^[a-z]{2}(?:-[a-zA-Z]{2})?$/.test(lang) ? lang : "ko";
  const cookieStore = await cookies();
  const hasSession = SESSION_COOKIE_NAMES.some((name) => Boolean(cookieStore.get(name)?.value));
  if (!hasSession) {
    redirect(`/${safeLang}/unauthorized`);
  }
  return (
    <RoleGuard requiredPermission="canManageSettings">
      {children}
    </RoleGuard>
  );
}
