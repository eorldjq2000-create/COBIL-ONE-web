import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import OrdersDashboardContent from "./components/OrdersDashboardContent";

export default async function OrdersDashboardPage({
  params,
}: {
  params: Promise<{ lang?: string }>;
}) {
  const resolvedParams = await params;
  const lang = resolvedParams?.lang || "ko";

  return (
    <SubscriptionGuard feature="salesDocs">
      <OrdersDashboardContent lang={lang} />
    </SubscriptionGuard>
  );
}
