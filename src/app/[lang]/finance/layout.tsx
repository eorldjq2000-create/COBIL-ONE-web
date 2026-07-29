import RoleGuard from "@/components/common/RoleGuard";

export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard requiredPermission="canViewFinance">
      {children}
    </RoleGuard>
  );
}
