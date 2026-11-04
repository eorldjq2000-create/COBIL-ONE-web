export async function isDocLibraryOpen(db: any, cc: string): Promise<boolean> {
  try {
    // 1. 글로벌 시스템 플래그 확인
    const globalSnap = await db.collection('SystemSettings').doc('FeatureFlags').get();
    if (globalSnap.exists && globalSnap.data()?.isDocLibraryReady === true) {
      return true;
    }

    // 2. 회사별 파일럿 플래그 확인
    const compSnap = await db
      .collection('Companies')
      .doc(cc)
      .collection('Settings')
      .doc('FeatureFlags')
      .get();
    if (compSnap.exists && compSnap.data()?.docLibraryPilot === true) {
      return true;
    }
  } catch (err) {
    console.warn('[DocLibraryFeatureFlag] Failed to read flag, falling back to false:', err);
  }

  return false;
}
