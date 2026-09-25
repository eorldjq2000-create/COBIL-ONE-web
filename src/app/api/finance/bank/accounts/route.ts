import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';

export function maskAccountNumber(accNo: string): string {
  if (!accNo || typeof accNo !== 'string') return '';
  const trimmed = accNo.trim();
  if (trimmed.length <= 4) return trimmed;
  return trimmed.slice(0, -4).replace(/[0-9a-zA-Z]/g, '*') + trimmed.slice(-4);
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = await checkWritePermission(uid, company_code, 'canWriteFinance', db);
    const canView = (userData as any).custom_permissions?.canViewFinance !== false;
    if (!isMasterOrAdmin && !canWrite && !canView) {
      return NextResponse.json({ error: '재무 열람 권한이 없습니다.' }, { status: 403 });
    }

    const accountsCol = db.collection('Companies').doc(company_code).collection('BankAccounts');
    const snap = await accountsCol.orderBy('created_at', 'desc').get().catch(() => accountsCol.get());

    const accounts = snap.docs.map((docSnap: FirebaseFirestore.QueryDocumentSnapshot) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        bankName: data.bankName || '',
        accountNumber: maskAccountNumber(data.accountNumber || ''),
        alias: data.alias || '',
        balance: Number(data.balance) || 0,
        status: data.status || 'ACTIVE',
        lastSyncedAt: data.last_synced_at || data.created_at || '방금 전',
        created_at: data.created_at || null,
      };
    });

    return NextResponse.json({ success: true, accounts });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 400 });

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canWriteFinance', db));
    if (!canWrite) return NextResponse.json({ error: '재무 쓰기 권한이 없습니다.' }, { status: 403 });

    const body = await req.json();
    const { action, payload } = body || {};
    if (!action) return NextResponse.json({ error: '필수 파라미터(action) 누락' }, { status: 400 });

    const accountsCol = db.collection('Companies').doc(company_code).collection('BankAccounts');

    if (action === 'CREATE') {
      const { bankName, accountNumber, alias, initialBalance, balance } = payload || {};
      if (!bankName?.trim() || !accountNumber?.trim()) {
        return NextResponse.json({ error: '은행명과 계좌번호는 필수입니다.' }, { status: 400 });
      }

      const cleanBankName = bankName.trim();
      const cleanAccNo = accountNumber.trim();
      const cleanAlias = (alias || '').trim() || cleanBankName;
      const parsedBalance = Math.round(Number(initialBalance ?? balance ?? 0));

      const dupQuery = await accountsCol.where('accountNumber', '==', cleanAccNo).limit(1).get();
      if (!dupQuery.empty) return NextResponse.json({ error: '이미 등록된 계좌번호입니다.' }, { status: 409 });

      const newDocRef = accountsCol.doc();
      const accountData = {
        id: newDocRef.id,
        bankName: cleanBankName,
        accountNumber: cleanAccNo,
        alias: cleanAlias,
        balance: parsedBalance,
        initial_balance: parsedBalance,
        status: 'ACTIVE',
        created_at: new Date().toISOString(),
        created_by: uid,
      };

      await newDocRef.set(accountData);
      return NextResponse.json({
        success: true,
        account: { ...accountData, accountNumber: maskAccountNumber(cleanAccNo) },
      }, { status: 201 });
    }

    if (action === 'UPDATE') {
      const { id, alias } = payload || {};
      if (!id || alias === undefined) return NextResponse.json({ error: '파라미터 누락' }, { status: 400 });
      const docRef = accountsCol.doc(id);
      const snap = await docRef.get();
      if (!snap.exists) return NextResponse.json({ error: '계좌 없음' }, { status: 404 });
      const updatedAlias = String(alias).trim() || snap.data()?.bankName || '';
      await docRef.update({ alias: updatedAlias, updated_at: new Date().toISOString() });
      return NextResponse.json({ success: true, id, alias: updatedAlias });
    }

    if (action === 'DEACTIVATE') {
      const { id } = payload || {};
      if (!id) return NextResponse.json({ error: '계좌 ID 누락' }, { status: 400 });
      const docRef = accountsCol.doc(id);
      const snap = await docRef.get();
      if (!snap.exists) return NextResponse.json({ error: '계좌 없음' }, { status: 404 });
      await docRef.update({ status: 'INACTIVE', updated_at: new Date().toISOString() });
      return NextResponse.json({ success: true, id, status: 'INACTIVE' });
    }

    return NextResponse.json({ error: '지원하지 않는 action' }, { status: 400 });
  } catch (error: any) {
    return apiError(error);
  }
}
