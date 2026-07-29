import RoleGuard from "@/components/common/RoleGuard";

export default function WarehouseLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard requiredPermission="canViewWarehouse">
      {children}
    </RoleGuard>
  );
}
