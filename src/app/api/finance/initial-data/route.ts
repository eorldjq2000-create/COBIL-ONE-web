import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { DEFAULT_ACCOUNTS } from '@/lib/defaultAccounts';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const db = getAdminDb();

    // 1. Fetch Accounts
    const accountsRef = db.collection('Companies').doc(cc).collection('Accounts');
    const accountsSnap = await accountsRef.get();
    
    interface AccountDoc {
      id?: string;
      code: string;
      name?: string;
      [key: string]: unknown;
    }

    let accounts: AccountDoc[] = [];
    if (accountsSnap.empty) {
      const batch = db.batch();
      DEFAULT_ACCOUNTS.forEach(acc => {
        const newDocRef = accountsRef.doc();
        const accData = { ...acc, created_at: new Date(), is_default: true };
        batch.set(newDocRef, accData);
        accounts.push({ ...acc, id: newDocRef.id });
      });
      await batch.commit();
    } else {
      accounts = accountsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as AccountDoc));
    }

    // Deduplicate accounts
    const uniqueAccounts = Array.from(new Map(accounts.map(item => [item.code, item])).values());
    const sortedAccounts = uniqueAccounts.sort((a, b) => a.code.localeCompare(b.code));

    // 2. Fetch Clients & Projects
    const [clientsSnap, projectsSnap] = await Promise.all([
      db.collection('Companies').doc(cc).collection('Clients').get(),
      db.collection('Companies').doc(cc).collection('Projects').get()
    ]);

    const clients = clientsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const projects = projectsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    return NextResponse.json({
      accounts: sortedAccounts,
      clients,
      projects
    });

  } catch (error: any) {
    console.error('initial-data API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
