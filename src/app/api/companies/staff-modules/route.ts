import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { getPricingConfig } from '@/lib/billing/seatPolicy.server';
import {
  getSeatTable,
  tallySeats,
  MODULE_IDS,
  type ModuleId,
  type CompanyLike,
  type UserLike,
  type InviteLike,
} from '@/lib/billing/seatPolicy';

class StaffModuleError extends Error {
  constructor(message: string, public code: string, public status = 400, public details?: Record<string, unknown>) {
    super(message);
    this.name = 'StaffModuleError';
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    if (auth.userData.role !== 'master' && auth.userData.role !== 'admin') {
      return NextResponse.json({ error: '관리자 전용 기능입니다.' }, { status: 403 });
    }
    const company_code = auth.userData.company_code;
    if (!company_code) return NextResponse.json({ error: '소속 회사가 없습니다.' }, { status: 400 });

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const rawAssignments = body.assignments;
    const assignmentsMap: Record<string, ModuleId[]> = {};

    if (Array.isArray(rawAssignments)) {
      for (const item of rawAssignments) {
        if (item && typeof item === 'object' && 'uid' in item && 'moduleAccess' in item) {
          assignmentsMap[String(item.uid)] = Array.isArray(item.moduleAccess) ? (item.moduleAccess as ModuleId[]) : [];
        }
      }
    } else if (rawAssignments && typeof rawAssignments === 'object') {
      for (const [uid, mods] of Object.entries(rawAssignments as Record<string, unknown>)) {
        assignmentsMap[uid] = Array.isArray(mods) ? (mods as ModuleId[]) : [];
      }
    } else {
      return NextResponse.json({ error: 'assignments 형식이 올바르지 않습니다.', code: 'INVALID_INPUT' }, { status: 400 });
    }

    for (const [uid, mods] of Object.entries(assignmentsMap)) {
      if (!uid) return NextResponse.json({ error: '잘못된 uid입니다.', code: 'INVALID_INPUT' }, { status: 400 });
      const seen = new Set<string>();
      for (const m of mods) {
        if (!MODULE_IDS.includes(m as ModuleId) || seen.has(m)) {
          return NextResponse.json({ error: '잘못된 모듈이 포함되어 있습니다.', code: 'INVALID_INPUT' }, { status: 400 });
        }
        seen.add(m);
      }
    }

    const adminDb = getAdminDb();
    const nowMs = Date.now();

    await adminDb.runTransaction(async (transaction) => {
      const companyRef = adminDb.collection('Companies').doc(company_code);
      const companySnap = await transaction.get(companyRef);
      if (!companySnap.exists) throw new StaffModuleError('회사를 찾을 수 없습니다.', 'NOT_FOUND', 404);

      const companyData = (companySnap.data() || {}) as CompanyLike;
      const pricing = await getPricingConfig(transaction);
      const seatTable = getSeatTable(companyData, pricing, nowMs);
      const seatModules = seatTable.seatModules;

      for (const mods of Object.values(assignmentsMap)) {
        for (const m of mods) {
          if (!seatModules.includes(m)) {
            throw new StaffModuleError('구독하지 않은 모듈은 배정할 수 없습니다.', 'MODULE_NOT_SUBSCRIBED', 400);
          }
        }
      }

      const usersSnap = await transaction.get(adminDb.collection('Users').where('company_code', '==', company_code));
      const nonWithdrawnUsers: Array<UserLike & { ref: FirebaseFirestore.DocumentReference }> = [];
      const validUids = new Set<string>();

      for (const doc of usersSnap.docs) {
        const u = doc.data() as UserLike;
        if (u.status === 'WITHDRAWN' || u.is_withdrawn === true) continue;
        validUids.add(doc.id);
        nonWithdrawnUsers.push({
          uid: doc.id, role: u.role, moduleAccess: u.moduleAccess,
          status: u.status, is_withdrawn: u.is_withdrawn,
          created_at: u.created_at, ref: doc.ref,
        });
      }

      for (const targetUid of Object.keys(assignmentsMap)) {
        if (!validUids.has(targetUid)) {
          throw new StaffModuleError('소속 직원이 아닌 사용자가 포함되어 있습니다.', 'INVALID_INPUT', 400);
        }
      }

      const invitesSnap = await transaction.get(
        adminDb.collection('Companies').doc(company_code).collection('StaffInvites').where('status', '==', 'PENDING')
      );
      const validInvites: InviteLike[] = (invitesSnap.docs || []).map((doc) => {
        const inv = doc.data() as InviteLike;
        return { id: doc.id, status: inv.status, module_access: inv.module_access, expires_at: inv.expires_at };
      });

      const isFirstSave = !companyData.seat_assignment_started_at;

      const currentTally = tallySeats(nonWithdrawnUsers, validInvites, seatModules, companyData, nowMs);
      const proposedUsers: UserLike[] = nonWithdrawnUsers.map((u) => ({
        ...u,
        moduleAccess: (u.uid && u.uid in assignmentsMap) ? assignmentsMap[u.uid] : u.moduleAccess,
      }));

      const proposedCompany: CompanyLike = {
        ...companyData,
        seat_assignment_started_at: companyData.seat_assignment_started_at || new Date(nowMs),
      };
      const proposedTally = tallySeats(proposedUsers, validInvites, seatModules, proposedCompany, nowMs);

      for (const m of seatModules) {
        const currentAssigned = currentTally[m]?.assigned || 0;
        const proposedAssigned = proposedTally[m]?.assigned || 0;
        const capacity = seatTable.modules[m]?.capacity || 0;
        const proposedUsed = proposedTally[m]?.used || 0;

        if (proposedAssigned > currentAssigned && proposedUsed > capacity) {
          throw new StaffModuleError(
            `모듈 좌석 한도를 초과했습니다. (${m})`,
            'MODULE_SEAT_LIMIT', 409,
            { module: m, limit: capacity, used: proposedUsed }
          );
        }
      }

      const nowTs = FieldValue.serverTimestamp();
      for (const [uid, newAccess] of Object.entries(assignmentsMap)) {
        const u = nonWithdrawnUsers.find((x) => x.uid === uid);
        if (u) {
          transaction.update(u.ref, {
            moduleAccess: newAccess,
            module_access_updated_at: nowTs,
            module_access_updated_by: auth.uid,
          });
        }
      }

      const companyUpdate: Record<string, unknown> = { invite_quota_rev: FieldValue.increment(1) };
      if (isFirstSave) companyUpdate.seat_assignment_started_at = nowTs;
      transaction.update(companyRef, companyUpdate);
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof StaffModuleError) {
      return NextResponse.json({ error: error.message, code: error.code, ...(error.details || {}) }, { status: error.status });
    }
    console.error('POST staff-modules error:', error);
    return NextResponse.json({ error: '모듈 배정 저장에 실패했습니다.' }, { status: 500 });
  }
}
