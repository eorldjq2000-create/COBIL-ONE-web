import { useMemo } from 'react';

/** Monthly stats for SalesDashboardFrame (moved verbatim). */
export function useSalesDashboardStats(salesOrders: any[]) {
  // 이번 달 통계 계산
  return useMemo(() => {
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    
    let revenue = 0;
    let count = 0;
    const clientFirstOrderMap = new Map<string, number>();

    salesOrders.forEach(order => {
      if (order.type !== 'SALE' || order.status === 'CANCELED') return;
      
      const orderTime = order.created_at?.toMillis?.() || 0;
      if (!orderTime) return;

      if (order.client) {
        if (!clientFirstOrderMap.has(order.client) || clientFirstOrderMap.get(order.client)! > orderTime) {
          clientFirstOrderMap.set(order.client, orderTime);
        }
      }

      if (orderTime >= thisMonthStart && order.status === 'APPROVED') {
        revenue += Number(order.amount || 0);
        count++;
      }
    });

    // 신규 고객 확보율 계산 로직
    let newClientsThisMonth = 0;
    clientFirstOrderMap.forEach(time => {
       if (time >= thisMonthStart) newClientsThisMonth++;
    });
    
    const totalClients = clientFirstOrderMap.size || 1;
    const rate = ((newClientsThisMonth / totalClients) * 100).toFixed(1);
    
    return {
      currentMonthRevenue: revenue,
      orderCount: count,
      newClientRate: rate,
      rateChange: 2.1 // 시뮬레이션된 증감률
    };
  }, [salesOrders]);
}
