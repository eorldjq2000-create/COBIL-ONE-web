import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { DEFAULT_ACCOUNTS } from '@/lib/defaultAccounts';
import { docBranchUid } from '@/lib/branch/docBranch';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const db = getAdminDb();
    const switchOn = await readBranchSwitch(db, cc);
    const scope = branchScope(authResult.userData, switchOn);

    // 1. Fetch Accounts
    const accountsRef = db.collection('Companies').doc(cc).collection('Accounts');
    const accountsQuery = scope === 'ALL' ? accountsRef : scopeAdminQuery(accountsRef, scope);
    let accountsSnap = await accountsQuery.get();
    
    interface AccountDoc {
      id?: string;
      code: string;
      name?: string;
      active?: boolean;
      [key: string]: unknown;
    }

    let accounts: AccountDoc[] = accountsSnap.docs.map(
      doc => ({ id: doc.id, ...doc.data() } as AccountDoc)
    );
    let activeAccounts = accounts.filter(item => item.active !== false);

    const isImp = Boolean(authResult.isImpersonation);
    if (!isImp && activeAccounts.length === 0) {
      await Promise.all(
        DEFAULT_ACCOUNTS.map(async (acc) => {
          const docRef = accountsRef.doc(acc.code);
          const accData = {
            ...acc,
            created_at: new Date(),
            is_default: true,
            active: true,
            branch_uid: docBranchUid({ common: true }),
          };
          try {
            await docRef.create(accData);
          } catch {
            // 이미 있으면 건너뜀 (동시 호출 중복 방지)
          }
        })
      );
      accountsSnap = await accountsRef.get();
      accounts = accountsSnap.docs.map(
        doc => ({ id: doc.id, ...doc.data() } as AccountDoc)
      );
      activeAccounts = accounts.filter(item => item.active !== false);
    } else if (isImp && activeAccounts.length === 0) {
      // 대리접속(imp) 시에는 DB 쓰기를 하지 않고 인메모리 기본 계정을 반환한다
      accounts = DEFAULT_ACCOUNTS.map(acc => ({ ...acc, id: acc.code, active: true } as AccountDoc));
      activeAccounts = accounts;
    } else if (!isImp && !accounts.some(a => a.code === '135')) {
      const default135 = DEFAULT_ACCOUNTS.find(a => a.code === '135') || {
        code: '135',
        name: '부가세대급금',
        type: 'ASSET' as const,
        description: '부가세대급금 계정',
      };
      const docRef = accountsRef.doc('135');
      const accData = {
        ...default135,
        created_at: new Date(),
        is_default: true,
        active: true,
        branch_uid: docBranchUid({ common: true }),
      };
      try {
        await docRef.create(accData);
        activeAccounts.push({ id: '135', ...accData });
      } catch {
        // 이미 있으면 건너뜀
      }
    }

    // Deduplicate accounts (prefer standard id === code if duplicates exist)
    const accountMap = new Map<string, AccountDoc>();
    for (const item of activeAccounts) {
      const existing = accountMap.get(item.code);
      if (!existing || item.id === item.code) {
        accountMap.set(item.code, item);
      }
    }
    const uniqueAccounts = Array.from(accountMap.values());
    const sortedAccounts = uniqueAccounts.sort((a, b) => a.code.localeCompare(b.code));

    // 2. Fetch Clients & Projects
    const projectsCol = db.collection('Companies').doc(cc).collection('Projects');
    const projectsQuery = scope === 'ALL' ? projectsCol : scopeAdminQuery(projectsCol, scope);
    const [clientsSnap, projectsSnap] = await Promise.all([
      db.collection('Companies').doc(cc).collection('Clients').get(),
      projectsQuery.get()
    ]);

    const clients = clientsSnap.docs.map(doc => ({ id: doc.id, client_name: doc.data().client_name || doc.data().name || '' }));
    const projects = projectsSnap.docs.map(doc => ({ id: doc.id, project_name: doc.data().project_name || doc.data().name || '' }));

    return NextResponse.json({
      accounts: sortedAccounts,
      clients,
      projects
    });

  } catch (error: any) {
    return apiError(error);
  }
}
