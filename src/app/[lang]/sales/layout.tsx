import RoleGuard from "@/components/common/RoleGuard";

export default function SalesLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard requiredPermission="canViewSales">
      {children}
    </RoleGuard>
  );
}
