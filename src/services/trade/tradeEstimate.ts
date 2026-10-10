import { planUsage } from '@/lib/usage/planUsage';
import { getUsagePricing } from '@/services/usage/usagePricing';

export async function estimateTradeCharge(
  db: any,
  cc: string,
  pageCount: number
): Promise<{ estimated_coins: number; free_trial_left: number }> {
  const pricing = await getUsagePricing(db);

  const trialSnap = await db
    .collection('Companies')
    .doc(cc)
    .collection('Settings')
    .doc('UsageTrials')
    .get();

  const trialData = trialSnap.exists ? trialSnap.data() : null;
  const used =
    trialData && typeof trialData.trade_doc_used === 'number'
      ? trialData.trade_doc_used
      : 0;

  const plan = planUsage({
    feature: 'trade_doc',
    pricing,
    monthlyData: null,
    ctx: { pages: pageCount, trialDocUsed: used },
  });

  const estimated_coins = plan.coins;
  const free_trial_left = pricing.trade_doc.charging_enabled
    ? Math.max(0, pricing.trade_doc.free_trial_docs - used)
    : 0;

  return { estimated_coins, free_trial_left };
}
