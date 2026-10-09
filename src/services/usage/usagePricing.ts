import { Firestore } from 'firebase-admin/firestore';
import { clampUsagePricing, type ClampedUsagePricing } from '@/lib/usage/usagePricingLimits';

export function usagePricingRef(db: any): any {
  return db.collection('SystemConfig').doc('UsagePricing');
}

export async function getUsagePricing(db?: Firestore | any): Promise<ClampedUsagePricing> {
  try {
    let firestore = db;
    if (!firestore) {
      const { getAdminDb } = await import('@/lib/firebase-admin');
      firestore = getAdminDb();
    }
    const snap = await usagePricingRef(firestore).get();
    if (!snap || !snap.exists) return clampUsagePricing(null);
    return clampUsagePricing(snap.data() as Record<string, any>);
  } catch {
    return clampUsagePricing(null);
  }
}
