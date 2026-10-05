import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import ExcelJS from 'exceljs';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { validateSpreadsheetFile, BATCH_CHUNK_SIZE } from '@/lib/excelValidation';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { validateInviteRows, RawRowItem } from '@/lib/hr/staffInvites/inviteRows';
import { generateInviteCode, formatInviteCode, hashInviteCode } from '@/lib/hr/staffInvites/inviteCode';
import { computeSeatUsage } from '@/lib/hr/staffInvites/inviteQuota';
import { getPlanLimits } from '@/lib/planLimits';
import { getPricingConfig } from '@/lib/billing/seatPolicy.server';
import { getSeatTable, tallySeats, MODULE_IDS, type ModuleId, type UserLike, type InviteLike } from '@/lib/billing/seatPolicy';
import { toEpochMs } from '@/lib/subscription/trialRule';

class StaffImportError extends Error {
  constructor(message: string, public code: string, public status = 400, public details?: Record<string, unknown>) { super(message); }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized', code: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    const userData = auth.userData;
    if (userData.role !== 'master' && userData.role !== 'admin') return NextResponse.json({ error: 'HR 관리 권한이 없습니다 (master/admin 전용).', code: 'FORBIDDEN' }, { status: 403 });
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: '소속 회사 정보가 없습니다.', code: 'INVALID_COMPANY' }, { status: 400 });

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const mode = (formData.get('mode') as string) || 'preview';
    if (!file) return NextResponse.json({ error: '업로드할 파일이 없습니다.', code: 'FILE_INVALID' }, { status: 400 });

    const rawModuleAccess = formData.get('moduleAccess') ?? formData.get('module_access');
    let moduleAccess: ModuleId[] = [];
    if (typeof rawModuleAccess === 'string') {
      try { const p = JSON.parse(rawModuleAccess); moduleAccess = Array.isArray(p) ? (p as ModuleId[]) : []; }
      catch { moduleAccess = rawModuleAccess.split(',').map((s) => s.trim()).filter(Boolean) as ModuleId[]; }
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const fileErr = validateSpreadsheetFile(file, buffer);
    if (fileErr) return NextResponse.json({ error: fileErr, code: 'FILE_INVALID' }, { status: 400 });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return NextResponse.json({ error: '시트가 비어있습니다.', code: 'FILE_INVALID' }, { status: 400 });

    const rawRows = worksheetToJson<RawRowItem>(worksheet, { headerRowIndex: 1, includeEmptyRows: false });
    if (rawRows.length === 0) return NextResponse.json({ error: '등록할 데이터가 없습니다.', code: 'NO_ROWS' }, { status: 400 });
    if (rawRows.length > BATCH_CHUNK_SIZE) return NextResponse.json({ error: '한 번에 최대 400명까지 가능합니다.', code: 'TOO_MANY_ROWS' }, { status: 400 });

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();
    if (!companySnap.exists) return NextResponse.json({ error: '회사를 찾을 수 없습니다.', code: 'INVALID_COMPANY' }, { status: 404 });
    const companyData = companySnap.data() || {};

    const pricing = await getPricingConfig();
    const seatTable = getSeatTable(companyData, pricing);

    if (!Array.isArray(moduleAccess) || moduleAccess.length === 0) {
      const activeMods = companyData.activeModules || {};
      const activeOrTrial = MODULE_IDS.filter((id) => activeMods[id]?.status === 'ACTIVE' || activeMods[id]?.status === 'TRIAL');
      moduleAccess = activeOrTrial.length > 0 ? activeOrTrial : (seatTable.seatModules.length > 0 ? [...seatTable.seatModules] : ['core', 'production', 'sales', 'finance', 'hr', 'approval']);
    }
    const invalidMod = moduleAccess.find((m) => !MODULE_IDS.includes(m));
    if (invalidMod) return NextResponse.json({ error: `잘못된 모듈: ${invalidMod}`, code: 'INVALID_MODULES' }, { status: 400 });
    const unsubs = moduleAccess.find((m) => !seatTable.seatModules.includes(m));
    if (unsubs) return NextResponse.json({ error: '미구독 모듈입니다.', code: 'MODULE_NOT_SUBSCRIBED' }, { status: 400 });

    const branchSnaps = await adminDb.collection('BranchCodes').where('company_code', '==', company_code).get();
    const validBranches = branchSnaps.docs.map((d) => d.data()?.branch_name).filter(Boolean) as string[];

    const existingEmployeeIds = new Set<string>();
    const nonWithdrawnUsers: UserLike[] = [];
    const usersSnap = await adminDb.collection('Users').where('company_code', '==', company_code).get();
    for (const d of usersSnap.docs) {
      const u = d.data() as UserLike & { employee_id?: string };
      if (u.status === 'WITHDRAWN' || u.is_withdrawn === true) continue;
      nonWithdrawnUsers.push({ uid: d.id, role: u.role, moduleAccess: u.moduleAccess, status: u.status, is_withdrawn: u.is_withdrawn });
      if (u.employee_id) existingEmployeeIds.add(String(u.employee_id).trim().toUpperCase());
    }

    const now = new Date();
    const invitesSnap = await companyRef.collection('StaffInvites').where('status', '==', 'PENDING').get();
    const pendingEmployeeIds = new Set<string>(), pendingNamePhones = new Set<string>(), validInvites: InviteLike[] = [];

    for (const d of invitesSnap.docs) {
      const data = d.data() as InviteLike & { employee_id?: string; name?: string; phone?: string };
      const expMs = toEpochMs(data.expires_at ?? data.expiresAt);
      if (expMs !== null && expMs > now.getTime()) {
        validInvites.push({ id: d.id, status: data.status, module_access: data.module_access, expires_at: data.expires_at });
        if (data.employee_id) pendingEmployeeIds.add(String(data.employee_id).trim().toUpperCase());
        if (data.name && data.phone) pendingNamePhones.add(`${data.name}:${data.phone}`);
      }
    }

    const parseResult = validateInviteRows(rawRows, {
      callerRole: userData.role, callerRank: userData.rank, validBranches,
      existingEmployeeIds, pendingEmployeeIds, pendingNamePhones,
    });

    const isCompanyActive = companyData.subscriptionStatus === 'ACTIVE';
    const planLimits = getPlanLimits(companyData);
    let seatAllowed = true;

    if (isCompanyActive) {
      const currentTally = tallySeats(nonWithdrawnUsers, validInvites, seatTable.seatModules, companyData, now.getTime());
      for (const m of moduleAccess) {
        if ((currentTally[m]?.used || 0) + parseResult.valid > (seatTable.modules[m]?.capacity || 0)) seatAllowed = false;
      }
      if (nonWithdrawnUsers.length + validInvites.length + parseResult.valid > seatTable.joinCap) seatAllowed = false;
    } else {
      seatAllowed = (nonWithdrawnUsers.length + validInvites.length + parseResult.valid) <= planLimits.maxStaff;
    }

    const maxStaff = isCompanyActive ? seatTable.joinCap : planLimits.maxStaff;
    const seatUsage = computeSeatUsage({ currentStaff: nonWithdrawnUsers.length, pendingInvites: validInvites.length, adding: parseResult.valid, maxStaff });
    seatUsage.allowed = seatAllowed;

    if (mode === 'preview') {
      return NextResponse.json({
        mode: 'preview', total: parseResult.total, valid: parseResult.valid, invalid: parseResult.invalid,
        seat: { ...seatUsage, moduleAccess, validRows: parseResult.valid }, ignoredColumns: parseResult.ignoredColumns, rows: parseResult.rows,
      });
    }

    if (parseResult.invalid > 0) return NextResponse.json({ error: '오류 행이 있습니다.', code: 'ROWS_INVALID', rows: parseResult.rows }, { status: 400 });
    if (!seatAllowed) return NextResponse.json({ error: '정원 초과', code: 'SEAT_LIMIT' }, { status: 400 });

    const expiresAt = Timestamp.fromDate(new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000));
    const createdItems = await adminDb.runTransaction(async (transaction) => {
      const tCompanySnap = await transaction.get(companyRef);
      const tCompanyData = tCompanySnap.data() || {};
      const tPricing = await getPricingConfig(transaction);
      const tSeatTable = getSeatTable(tCompanyData, tPricing);
      const tUsers = await transaction.get(adminDb.collection('Users').where('company_code', '==', company_code));
      const tExistingEmployeeIds = new Set<string>(), tNonWithdrawn: UserLike[] = [];
      for (const d of tUsers.docs) {
        const u = d.data() as UserLike & { employee_id?: string };
        if (u.status !== 'WITHDRAWN' && !u.is_withdrawn) tNonWithdrawn.push({ uid: d.id, role: u.role, moduleAccess: u.moduleAccess });
        if (u.employee_id) tExistingEmployeeIds.add(String(u.employee_id).trim().toUpperCase());
      }

      const tPendingSnap = await transaction.get(companyRef.collection('StaffInvites').where('status', '==', 'PENDING'));
      const tValidInvites: InviteLike[] = [];
      for (const d of tPendingSnap.docs) {
        const data = d.data() as InviteLike & { employee_id?: string };
        const expMs = toEpochMs(data.expires_at ?? data.expiresAt);
        if (expMs !== null && expMs > now.getTime()) {
          tValidInvites.push({ id: d.id, status: data.status, module_access: data.module_access, expires_at: data.expires_at });
          if (data.employee_id) tExistingEmployeeIds.add(String(data.employee_id).trim().toUpperCase());
        }
      }

      for (const rowResult of parseResult.rows) {
        if (!rowResult.ok || !rowResult.data) continue;
        const empId = rowResult.data.employee_id ? String(rowResult.data.employee_id).trim().toUpperCase() : null;
        if (empId && tExistingEmployeeIds.has(empId)) throw new StaffImportError('중복 사번', 'DUPLICATE_EMPLOYEE_ID', 409);
      }

      if (tCompanyData.subscriptionStatus === 'ACTIVE') {
        const tTally = tallySeats(tNonWithdrawn, tValidInvites, tSeatTable.seatModules, tCompanyData, now.getTime());
        for (const m of moduleAccess) {
          const used = tTally[m]?.used || 0, cap = tSeatTable.modules[m]?.capacity || 0;
          if (used + parseResult.valid > cap) throw new StaffImportError('정원 부족', 'SEAT_LIMIT', 400, { module: m, limit: cap, used: used + parseResult.valid });
        }
      } else if (tNonWithdrawn.length + tValidInvites.length + parseResult.valid > getPlanLimits(tCompanyData).maxStaff) {
        throw new StaffImportError('정원 부족', 'SEAT_LIMIT', 400);
      }

      const items: Array<{ inviteId: string; row: number; name: string; code: string; link: string }> = [];
      for (const rowResult of parseResult.rows) {
        if (!rowResult.ok || !rowResult.data) continue;
        const rawCode = generateInviteCode(), formattedCode = formatInviteCode(rawCode);
        const codeHash = hashInviteCode(company_code, rawCode);
        const inviteDocRef = companyRef.collection('StaffInvites').doc();
        transaction.set(inviteDocRef, {
          name: rowResult.data.name, email: rowResult.data.email || null, phone: rowResult.data.phone || null,
          rank: rowResult.data.rank, department: rowResult.data.department || null, join_date: rowResult.data.join_date || null,
          employee_id: rowResult.data.employee_id || null, branch: rowResult.data.branch || null, module_access: moduleAccess,
          code_hash: codeHash, status: 'PENDING', expires_at: expiresAt, created_by: auth.uid, created_at: FieldValue.serverTimestamp(),
        });
        items.push({ inviteId: inviteDocRef.id, row: rowResult.row, name: rowResult.data.name, code: formattedCode, link: `/ko/register-staff#invite=${formattedCode}` });
      }
      transaction.update(companyRef, { invite_quota_rev: FieldValue.increment(1) });
      return items;
    });

    const expIso = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    return NextResponse.json({ mode: 'commit', created: createdItems.length, expires_at: expIso, items: createdItems }, { status: 201, headers: { 'Cache-Control': 'no-store, private' } });
  } catch (error: unknown) {
    if (error instanceof StaffImportError) return NextResponse.json({ error: error.message, code: error.code, ...(error.details || {}) }, { status: error.status });
    const isLim = (error as { message?: string })?.message === 'SEAT_LIMIT';
    if (isLim) {
      return NextResponse.json({ error: '정원이 부족합니다.', code: 'SEAT_LIMIT' }, { status: 400 });
    }
    return apiError(error, '직원 초대 일괄 등록 중 서버 오류가 발생했습니다.', 500);
  }
}
