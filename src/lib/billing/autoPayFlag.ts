import { getAdminDb } from '../firebase-admin';

export async function isAutoPayReady(): Promise<boolean> {
  try {
    const snap = await getAdminDb().collection('SystemSettings').doc('FeatureFlags').get();
    if (!snap.exists) return false;
    return Boolean(snap.data()?.isAutoPayReady);
  } catch {
    return false;
  }
}
