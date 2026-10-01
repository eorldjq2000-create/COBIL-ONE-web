import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import SalesOrdersContent from "./components/SalesOrdersContent";

export default function SalesOrdersPage() {
  return (
    <SubscriptionGuard feature="salesDocs">
      <SalesOrdersContent />
    </SubscriptionGuard>
  );
}
