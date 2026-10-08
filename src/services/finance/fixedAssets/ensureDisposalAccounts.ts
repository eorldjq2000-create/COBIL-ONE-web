import { docBranchUid } from '@/lib/branch/docBranch';

interface AccountSeedDef {
  code: string;
  name: string;
  type: string;
  description: string;
}

const DISPOSAL_ACCOUNTS: AccountSeedDef[] = [
  {
    code: '914',
    name: '유형자산처분이익',
    type: 'REVENUE',
    description: '유형자산처분이익 계정',
  },
  {
    code: '954',
    name: '유형자산처분손실',
    type: 'EXPENSE',
    description: '유형자산처분손실 계정',
  },
];

export async function ensureDisposalAccounts(adminDb: any, cc: string): Promise<void> {
  if (!adminDb || !cc) return;

  try {
    const accountsRef = adminDb.collection('Companies').doc(cc).collection('Accounts');
    const limitSnap = await accountsRef.limit(100).get();
    if (limitSnap.empty) {
      return;
    }

    const hasActive = limitSnap.docs.some((doc: any) => {
      const data = typeof doc?.data === 'function' ? doc.data() : doc;
      return data?.active !== false;
    });
    if (!hasActive) {
      return;
    }

    for (const acc of DISPOSAL_ACCOUNTS) {
      try {
        const accDoc = await accountsRef.doc(acc.code).get();
        if (accDoc.exists) {
          continue;
        }

        const accData = {
          code: acc.code,
          name: acc.name,
          type: acc.type,
          description: acc.description,
          is_default: true,
          active: true,
          created_at: new Date(),
          branch_uid: docBranchUid({ common: true }),
        };

        await accountsRef.doc(acc.code).create(accData);
      } catch (createErr: any) {
        const msg = String(createErr?.message || '');
        const code = createErr?.code;
        if (
          code !== 6 &&
          code !== 'ALREADY_EXISTS' &&
          !msg.includes('ALREADY_EXISTS') &&
          !msg.toLowerCase().includes('already exists')
        ) {
          console.warn(`[ensureDisposalAccounts] Accounts/${acc.code} 생성 경고: ${msg || createErr}`);
        }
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
      console.warn(`[ensureDisposalAccounts] Accounts 조회 경고: ${m || e}`);
    }
  }
}
