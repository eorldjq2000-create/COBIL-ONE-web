import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';
import { resolveBranchRef, BranchRef } from '@/lib/branch/branchMaster';
import type { StaffTransferContext } from './transferHandlers';

export async function resolveBranchInput(
  db: any,
  cc: string,
  payload: any
): Promise<BranchRef | null> {
  const uid = typeof payload?.branch_uid === 'string' && payload.branch_uid.trim()
    ? payload.branch_uid.trim()
    : undefined;
  const nameOrUid = typeof payload?.branch === 'string' && payload.branch.trim()
    ? payload.branch.trim()
    : typeof payload?.toBranch === 'string' && payload.toBranch.trim()
    ? payload.toBranch.trim()
    : undefined;

  if (!uid && !nameOrUid) return null;

  if (uid) {
    return await resolveBranchRef(db, cc, { branch_uid: uid });
  }
  if (nameOrUid) {
    const byName = await resolveBranchRef(db, cc, { branch_name: nameOrUid });
    if (byName) return byName;
    return await resolveBranchRef(db, cc, { branch_uid: nameOrUid });
  }
  return null;
}

export async function handleRequestTransfer(ctx: StaffTransferContext): Promise<NextResponse> {
  const {
    db,
    myCompany,
    myUid,
    myData,
    myWeight,
    isMaster,
    isManagerOrAbove,
    targetUid,
    targetData,
    targetWeight,
    payload,
  } = ctx;

  if (!isManagerOrAbove) {
    return NextResponse.json({ error: '부장급 이상만 인사이동을 요청할 수 있습니다.' }, { status: 403 });
  }
  if (targetUid === myUid) {
    return NextResponse.json({ error: '본인을 인사이동할 수 없습니다.' }, { status: 400 });
  }
  if (!isMaster && targetWeight >= myWeight) {
    return NextResponse.json({ error: '동급 또는 상급자는 인사이동할 수 없습니다.' }, { status: 403 });
  }

  const toBranch = payload?.toBranch;
  const branchUid = payload?.branch_uid;
  if ((!toBranch || typeof toBranch !== 'string') && (!branchUid || typeof branchUid !== 'string')) {
    return NextResponse.json({ error: '이동할 지점 정보가 필요합니다.' }, { status: 400 });
  }

  let branchRef: BranchRef | null = null;
  let queryFailed = false;
  try {
    if (branchUid) {
      branchRef = await resolveBranchRef(db, myCompany, { branch_uid: branchUid });
    } else if (toBranch) {
      branchRef = await resolveBranchRef(db, myCompany, { branch_name: toBranch });
      if (!branchRef) {
        branchRef = await resolveBranchRef(db, myCompany, { branch_uid: toBranch });
      }
    }
  } catch {
    queryFailed = true;
  }

  let finalToBranch = typeof toBranch === 'string' ? toBranch : '';
  let finalToBranchUid: string | null = null;

  if (branchRef) {
    finalToBranch = branchRef.name;
    finalToBranchUid = branchRef.uid;
  } else if (!queryFailed) {
    return NextResponse.json({ error: '존재하지 않는 지점입니다.' }, { status: 400 });
  } else {
    const hrDoc = await db.collection('Companies').doc(myCompany).collection('Settings').doc('HR').get();
    const hrData = hrDoc.exists ? hrDoc.data() : null;
    const hrBranches: string[] = Array.isArray(hrData?.branches) ? hrData.branches : [];
    const isValidBranch = hrBranches.includes(toBranch) || isHqBranch(toBranch);
    if (!isValidBranch) {
      return NextResponse.json({ error: '유효하지 않은 지점입니다.' }, { status: 400 });
    }
  }

  const currentBranch = targetData.branch;
  const currentIsHq = !currentBranch || isHqBranch(currentBranch);
  const isSameBranch = currentIsHq ? isHqBranch(finalToBranch) : sameBranch(currentBranch, finalToBranch);
  if (isSameBranch) {
    return NextResponse.json({ error: '현재 소속 지점과 동일한 지점으로는 이동할 수 없습니다.' }, { status: 400 });
  }

  const transferSnap = await db
    .collection('Companies')
    .doc(myCompany)
    .collection('BranchTransfers')
    .where('staff_uid', '==', targetUid)
    .get();

  const hasPending = transferSnap.docs.some((doc: any) => doc.data()?.status === 'PENDING');
  if (hasPending) {
    return NextResponse.json({ error: '이미 대기 중인 인사이동 요청이 있습니다.' }, { status: 409 });
  }

  const fromBranch = targetData.branch || '본사';
  const newTransferRef = db.collection('Companies').doc(myCompany).collection('BranchTransfers').doc();
  const transferRecord: Record<string, any> = {
    staff_uid: targetUid,
    staff_name: targetData.user_name || '',
    from_branch: fromBranch,
    to_branch: finalToBranch,
    status: 'PENDING' as const,
    requested_at: FieldValue.serverTimestamp(),
    requested_by_name: myData.user_name || '',
    requested_by_uid: myUid,
  };
  if (finalToBranchUid !== null || branchRef !== null) {
    transferRecord.to_branch_uid = finalToBranchUid;
  }

  await newTransferRef.set(transferRecord);
  return NextResponse.json({ success: true });
}
