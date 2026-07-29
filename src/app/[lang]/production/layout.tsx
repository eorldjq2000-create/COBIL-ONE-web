import RoleGuard from "@/components/common/RoleGuard";

export default function ProductionLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard requiredPermission="canViewProduction">
      {children}
    </RoleGuard>
  );
}
