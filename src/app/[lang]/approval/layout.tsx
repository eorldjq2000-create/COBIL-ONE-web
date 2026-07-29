import RoleGuard from "@/components/common/RoleGuard";

export default function ApprovalLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard requiredPermission="canViewApproval">
      {children}
    </RoleGuard>
  );
}
