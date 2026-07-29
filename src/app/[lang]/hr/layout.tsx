import RoleGuard from "@/components/common/RoleGuard";

export default function HRLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard requiredPermission="canViewHR">
      {children}
    </RoleGuard>
  );
}
