/**
 * capacityPolicy.ts
 * 창고 용량 초과 입고 정책 ('WARN' | 'BLOCK')
 */

export type CapacityPolicy = 'WARN' | 'BLOCK';

export const DEFAULT_CAPACITY_POLICY: CapacityPolicy = 'WARN';

export function isValidCapacityPolicy(value: unknown): value is CapacityPolicy {
  return value === 'WARN' || value === 'BLOCK';
}

export async function getCapacityPolicy(db: any, cc: string): Promise<CapacityPolicy> {
  if (!db || !cc) {
    return DEFAULT_CAPACITY_POLICY;
  }
  try {
    const snap = await db.collection('Companies').doc(cc).collection('config').doc('warehouse').get();
    if (!snap || !snap.exists) {
      return DEFAULT_CAPACITY_POLICY;
    }
    const data = snap.data();
    const policy = data?.capacity_policy;
    if (isValidCapacityPolicy(policy)) {
      return policy;
    }
    return DEFAULT_CAPACITY_POLICY;
  } catch {
    return DEFAULT_CAPACITY_POLICY;
  }
}
