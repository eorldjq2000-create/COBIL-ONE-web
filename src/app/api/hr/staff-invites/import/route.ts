import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { validateSpreadsheetFile, BATCH_CHUNK_SIZE } from '@/lib/excelValidation';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { validateInviteRows, RawRowItem } from '@/lib/hr/staffInvites/inviteRows';
import { computeSeatUsage } from '@/lib/hr/staffInvites/inviteQuota';
import { generateInviteCode, formatInviteCode, hashInviteCode } from '@/lib/hr/staffInvites/inviteCode';
import { getPlanLimits } from '@/lib/planLimits';

class StaffImportError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status = 400) {
    super(message);
    this.name = 'StaffImportError';
    this.code = code;
    this.status = status;
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized', code: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const userData = auth.userData;
    if (userData.role !== 'master' && userData.role !== 'admin') {
      return NextResponse.json({ error: 'HR 관리 권한이 없습니다 (master/admin 전용).', code: 'FORBIDDEN' }, { status: 403 });
    }
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: '소속 회사 정보가 없습니다.', code: 'INVALID_COMPANY' }, { status: 400 });

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const mode = (formData.get('mode') as string) || 'preview';
    if (!file) return NextResponse.json({ error: '업로드할 파일이 없습니다.', code: 'FILE_INVALID' }, { status: 400 });

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileErr = validateSpreadsheetFile(file, buffer);
    if (fileErr) return NextResponse.json({ error: fileErr, code: 'FILE_INVALID' }, { status: 400 });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return NextResponse.json({ error: '시트가 비어있습니다.', code: 'FILE_INVALID' }, { status: 400 });

    const rawRows = worksheetToJson<RawRowItem>(worksheet, { headerRowIndex: 1, includeEmptyRows: false });
    if (rawRows.length === 0) return NextResponse.json({ error: '등록할 데이터가 없습니다.', code: 'NO_ROWS' }, { status: 400 });
    if (rawRows.length > BATCH_CHUNK_SIZE) {
      return NextResponse.json({ error: '한 번에 최대 400명까지 등록할 수 있습니다.', code: 'TOO_MANY_ROWS' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();
    if (!companySnap.exists) return NextResponse.json({ error: '회사를 찾을 수 없습니다.', code: 'INVALID_COMPANY' }, { status: 404 });
    const companyData = companySnap.data();

    const branchSnaps = await adminDb.collection('BranchCodes').where('company_code', '==', company_code).get();
    const validBranches = branchSnaps.docs.map((d) => d.data()?.branch_name).filter(Boolean) as string[];

    const now = new Date();
    const usersSnap = await adminDb.collection('Users').where('company_code', '==', company_code).get();
    const existingEmployeeIds = new Set<string>();
    usersSnap.docs.forEach((d) => { const emp = d.data()?.employee_id; if (emp) existingEmployeeIds.add(String(emp).trim().toUpperCase()); });

    const pendingSnap = await adminDb.collection('Companies').doc(company_code).collection('StaffInvites').where('status', '==', 'PENDING').get();
    const pendingEmployeeIds = new Set<string>();
    const pendingNamePhones = new Set<string>();
    let pendingCount = 0;
    pendingSnap.docs.forEach((d) => {
      const data = d.data();
      if (data?.expires_at && data.expires_at.toDate() > now) {
        pendingCount++;
        if (data.employee_id) pendingEmployeeIds.add(String(data.employee_id).trim().toUpperCase());
        if (data.name && data.phone) pendingNamePhones.add(`${data.name}:${data.phone}`);
      }
    });

    const parseResult = validateInviteRows(rawRows, {
      callerRole: userData.role, callerRank: userData.rank, validBranches,
      existingEmployeeIds, pendingEmployeeIds, pendingNamePhones,
    });

    const currentStaffCount = companyData?.currentStaffCount || usersSnap.size;
    const planLimits = getPlanLimits(companyData);
    const seat = computeSeatUsage({ currentStaff: currentStaffCount, pendingInvites: pendingCount, adding: parseResult.valid, maxStaff: planLimits.maxStaff });

    if (mode === 'preview') {
      return NextResponse.json({
        mode: 'preview', total: parseResult.total, valid: parseResult.valid, invalid: parseResult.invalid,
        seat, ignoredColumns: parseResult.ignoredColumns, rows: parseResult.rows,
      });
    }

    if (parseResult.invalid > 0) {
      return NextResponse.json({ error: '오류가 있는 행이 있습니다.', code: 'ROWS_INVALID', rows: parseResult.rows }, { status: 400 });
    }
    if (!seat.allowed) return NextResponse.json({ error: '직원 정원을 초과했습니다.', code: 'SEAT_LIMIT', seat }, { status: 400 });

    const expiresAtDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const expiresAt = Timestamp.fromDate(expiresAtDate);

    const createdItems = await adminDb.runTransaction(async (transaction) => {
      const tCompanySnap = await transaction.get(companyRef);
      const tCompanyData = tCompanySnap.data();
      const tLimits = getPlanLimits(tCompanyData);
      let tStaffCount = tCompanyData?.currentStaffCount || 0;
      const tUsers = await transaction.get(adminDb.collection('Users').where('company_code', '==', company_code));
      if (tStaffCount === 0) {
        tStaffCount = tUsers.size;
      }
      const tPendingSnap = await transaction.get(adminDb.collection('Companies').doc(company_code).collection('StaffInvites').where('status', '==', 'PENDING'));

      const tExistingEmployeeIds = new Set<string>();
      (tUsers.docs || []).forEach((d) => {
        const emp = d.data()?.employee_id;
        if (emp) tExistingEmployeeIds.add(String(emp).trim().toUpperCase());
      });

      let tPendingCount = 0;
      (tPendingSnap.docs || []).forEach((d) => {
        const data = d.data();
        if (data?.expires_at && data.expires_at.toDate() > now) {
          tPendingCount++;
          if (data.employee_id) {
            tExistingEmployeeIds.add(String(data.employee_id).trim().toUpperCase());
          }
        }
      });

      for (const rowResult of parseResult.rows) {
        if (!rowResult.ok || !rowResult.data) continue;
        const empId = rowResult.data.employee_id ? String(rowResult.data.employee_id).trim().toUpperCase() : null;
        if (empId && tExistingEmployeeIds.has(empId)) {
          throw new StaffImportError('이미 등록되었거나 초대 대기 중인 사번이 있습니다.', 'DUPLICATE_EMPLOYEE_ID', 409);
        }
      }

      if (tStaffCount + tPendingCount + parseResult.valid > tLimits.maxStaff) {
        throw new StaffImportError('정원이 부족합니다.', 'SEAT_LIMIT', 400);
      }

      const items: Array<{ inviteId: string; row: number; name: string; code: string; link: string }> = [];

      for (const rowResult of parseResult.rows) {
        if (!rowResult.ok || !rowResult.data) continue;
        const rawCode = generateInviteCode();
        const formattedCode = formatInviteCode(rawCode);
        const codeHash = hashInviteCode(company_code, rawCode);
        const inviteDocRef = adminDb.collection('Companies').doc(company_code).collection('StaffInvites').doc();

        transaction.set(inviteDocRef, {
          name: rowResult.data.name, email: rowResult.data.email || null, phone: rowResult.data.phone || null,
          rank: rowResult.data.rank, department: rowResult.data.department || null, join_date: rowResult.data.join_date || null,
          employee_id: rowResult.data.employee_id || null, branch: rowResult.data.branch || null,
          code_hash: codeHash, status: 'PENDING', expires_at: expiresAt, created_by: auth.uid, created_at: FieldValue.serverTimestamp(),
        });
        items.push({ inviteId: inviteDocRef.id, row: rowResult.row, name: rowResult.data.name, code: formattedCode, link: `/ko/register-staff#invite=${formattedCode}` });
      }
      transaction.update(companyRef, { invite_quota_rev: FieldValue.increment(1) });
      return items;
    });

    return NextResponse.json({ mode: 'commit', created: createdItems.length, expires_at: expiresAtDate.toISOString(), items: createdItems }, {
      status: 201, headers: { 'Cache-Control': 'no-store, private' },
    });
  } catch (error: unknown) {
    if (error instanceof StaffImportError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    if ((error as { message?: string })?.message === 'SEAT_LIMIT') return NextResponse.json({ error: '정원이 부족합니다.', code: 'SEAT_LIMIT' }, { status: 400 });
    return NextResponse.json({ error: '직원 일괄 등록 중 오류가 발생했습니다.', code: 'SERVER_ERROR' }, { status: 500 });
  }
}
