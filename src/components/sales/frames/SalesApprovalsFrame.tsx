import React from 'react';
import { FileText } from "lucide-react";
import OrderApprovalsTab from '@/components/sales/OrderApprovalsTab';

export default function SalesApprovalsFrame({
  inventoryOrders, canApproveOrders, company_code, loadSalesOrders, salesOrders
}: {
  inventoryOrders: any[];
  canApproveOrders: boolean;
  company_code?: string;
  loadSalesOrders: () => void;
  salesOrders?: any[];
}) {
  return (
    <div className="w-full h-full bg-gray-50 dark:bg-[#0a0a0a] overflow-y-auto no-scrollbar">
      <div className="flex flex-col min-h-full p-4 md:p-6 gap-6">
        <OrderApprovalsTab
          inventoryOrders={inventoryOrders}
          canApproveOrders={canApproveOrders}
          company_code={company_code || ''}
          loadSalesOrders={loadSalesOrders}
          salesOrders={salesOrders}
        />
      </div>
      
      {/* Spacer for bottom scroll padding (Epic rule) */}
      <div className="h-[200px] shrink-0 w-full" />
    </div>
  );
}
