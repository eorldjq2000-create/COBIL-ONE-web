import { ACCOUNT_CHART } from './accountChart';
import { docBranchUid } from '@/lib/branch/docBranch';

export async function ensureAccount135(adminDb: any, cc: string): Promise<void> {
  try {
    const accountsRef = adminDb.collection('Companies').doc(cc).collection('Accounts');
    const limitSnap = await accountsRef.limit(100).get();
    if (limitSnap.empty) {
      return;
    }

    const hasActive = limitSnap.docs.some((doc: any) => {
      const data = doc?.data?.() ?? doc;
      return data?.active !== false;
    });
    if (!hasActive) {
      return;
    }

    const acc135Doc = await accountsRef.doc('135').get();
    if (acc135Doc.exists) {
      return;
    }

    const chart135 = ACCOUNT_CHART.find((a) => a.code === '135');
    const accData = {
      code: '135',
      name: chart135 ? chart135.name : '부가세대급금',
      type: 'ASSET',
      description: '부가세대급금 계정',
      is_default: true,
      active: true,
      created_at: new Date(),
      branch_uid: docBranchUid({ common: true }),
    };

    try {
      await accountsRef.doc('135').create(accData);
    } catch (createErr: any) {
      const msg = String(createErr?.message || '');
      const code = createErr?.code;
      if (
        code !== 6 &&
        code !== 'ALREADY_EXISTS' &&
        !msg.includes('ALREADY_EXISTS') &&
        !msg.toLowerCase().includes('already exists')
      ) {
        console.warn(`[ensureAccount135] Accounts/135 생성 경고: ${msg || createErr}`);
      }
    }
  } catch (e: any) {
    const m = String(e?.message || '');
    const code = e?.code;
    if (
      code !== 6 &&
      code !== 'ALREADY_EXISTS' &&
      !m.includes('ALREADY_EXISTS') &&
      !m.toLowerCase().includes('already exists')
    ) {
      console.warn(`[ensureAccount135] Accounts/135 조회 경고: ${m || e}`);
    }
  }
}
