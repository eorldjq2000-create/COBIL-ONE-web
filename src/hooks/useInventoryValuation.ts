import { useQuery } from "@tanstack/react-query";
import { v2AuthFetch } from "@/lib/v2/authFetch";

interface UseInventoryValuationProps {
  company_code: string | undefined;
  branchName?: string;
  isExecutive?: boolean;
}

export function useInventoryValuation({ company_code, branchName, isExecutive = true }: UseInventoryValuationProps) {
  return useQuery({
    queryKey: ["inventoryValuation", company_code, branchName],
    queryFn: async () => {
      if (!company_code || company_code === "BLOCK_ACCESS") {
        return { totalAssetValue: 0, lastMonthValuation: 0, inventoryGrowthRate: null };
      }

      let totalAssetValue = 0;
      let lastMonthValuation = 0;
      let inventoryGrowthRate: number | null = null;

      try {
        const res = await v2AuthFetch('/api/v2/engines/valuation?limit=10', {
          headers: { 'x-company-id': company_code },
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          const rows = Array.isArray(data.rows) ? data.rows : [];
          if (rows.length > 0) {
            totalAssetValue = Number(rows[0].total_valuation_krw || rows[0].valuation_amount || 0);
            if (rows.length > 1) {
              lastMonthValuation = Number(rows[1].total_valuation_krw || rows[1].valuation_amount || 0);
              if (lastMonthValuation > 0) {
                inventoryGrowthRate = ((totalAssetValue - lastMonthValuation) / lastMonthValuation) * 100;
              } else {
                inventoryGrowthRate = 0;
              }
            }
            return { totalAssetValue, lastMonthValuation, inventoryGrowthRate };
          }
        }
      } catch (e) {
        console.warn('Failed to load v2 valuation:', e);
      }

      try {
        const balRes = await v2AuthFetch('/api/v2/r/stock-balances?limit=200', {
          headers: { 'x-company-id': company_code },
        });
        if (balRes.ok) {
          const balData = await balRes.json().catch(() => ({}));
          const rows = Array.isArray(balData.rows) ? balData.rows : [];
          totalAssetValue = rows.reduce((acc: number, row: any) => {
            const qty = Number(row.on_hand || row.quantity || 0);
            const cost = Number(row.unit_cost_krw || row.average_cost_krw || row.cost || 0);
            return acc + Math.floor(qty * cost);
          }, 0);
        }
      } catch (e) {
        console.warn('Failed to load stock-balances:', e);
      }

      return { totalAssetValue, lastMonthValuation, inventoryGrowthRate };
    },
    enabled: !!company_code && isExecutive,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}
