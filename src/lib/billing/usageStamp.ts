import { after } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { modulesForApiPath } from '@/lib/subscription/apiModuleGate';

const THROTTLE_MS = 10 * 60 * 1000; // 10 min
const stampCache = new Map<string, number>();

export function queueUsageStamp(
  company_code: string,
  uid: string,
  module: string,
  kind: 'WRITE' | 'DOWNLOAD',
  path?: string
): void {
  const now = Date.now();
  const key = `${company_code}:${module}:${kind}`;
  const last = stampCache.get(key) || 0;
  if (now - last < THROTTLE_MS) return;

  stampCache.set(key, now);

  const fn = async () => {
    try {
      const db = getAdminDb();
      const compRef = db.collection('Companies').doc(company_code);
      const compSnap = await compRef.get();
      if (!compSnap.exists) return;
      const compData = compSnap.data() || {};
      
      if (compData.subscriptionStatus !== 'ACTIVE') return;

      const usageRef = compRef.collection('BillingUsage').doc('last');
      const stamp = { at: new Date(now), path: path || '', uid, kind };
      const updateData: any = {
        modules: { [module]: stamp }
      };
      
      if (kind === 'DOWNLOAD') {
        updateData.last_download = { at: stamp.at, path: stamp.path, uid };
      } else {
        updateData.last_write = { at: stamp.at, path: stamp.path, uid, module };
      }

      await usageRef.set(updateData, { merge: true });
    } catch (e) {
      console.error('queueUsageStamp error:', e);
    }
  };

  try {
    after(fn);
  } catch {
    fn().catch(() => {});
  }
}

export function queueDownloadStamp(company_code: string, uid: string, path: string): void {
  const mods = modulesForApiPath(path);
  let module = 'core';
  if (Array.isArray(mods) && mods.length > 0) {
    module = mods[0];
  }
  queueUsageStamp(company_code, uid, module, 'DOWNLOAD', path);
}
