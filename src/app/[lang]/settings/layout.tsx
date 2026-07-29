import RoleGuard from "@/components/common/RoleGuard";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard requiredPermission="canManageSettings">
      {children}
    </RoleGuard>
  );
}
