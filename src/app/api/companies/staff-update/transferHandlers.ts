import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { RankWeight, RankType } from '@/constants/rankWeight';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';

export interface StaffTransferContext {
  db: any;
  myCompany: string;
  myUid: string;
  myData: any;
  myWeight: number;
  isMaster: boolean;
  isDirectorOrAbove: boolean;
  isManagerOrAbove: boolean;
  targetUid: string;
  targetRef: any;
  targetData: any;
  targetWeight: number;
  payload: any;
}

export async function handleImmediateTransfer(ctx: StaffTransferContext): Promise<NextResponse> {
  const { isDirectorOrAbove, targetUid, myUid, isMaster, targetWeight, myWeight, payload, targetRef } = ctx;
  if (!isDirectorOrAbove) {
    return NextResponse.json({ error: '이사급 이상만 즉시 인사이동할 수 있습니다.' }, { status: 403 });
  }
  if (targetUid === myUid) {
    return NextResponse.json({ error: '본인을 인사이동할 수 없습니다.' }, { status: 400 });
  }
  if (!isMaster && targetWeight >= myWeight) {
    return NextResponse.json({ error: '동급 또는 상급자는 인사이동할 수 없습니다.' }, { status: 403 });
  }
  const { toBranch } = payload || {};
  if (!toBranch) return NextResponse.json({ error: '이동할 지점 정보가 필요합니다.' }, { status: 400 });
  await targetRef.update({ branch: toBranch, custom_permissions: {} });
  return NextResponse.json({ success: true });
}

export async function handleAcceptTransfer(ctx: StaffTransferContext): Promise<NextResponse> {
  const { isManagerOrAbove, payload, db, myCompany, isMaster, myWeight } = ctx;
  if (!isManagerOrAbove) {
    return NextResponse.json({ error: '지점장급 이상만 인사이동을 승인할 수 있습니다.' }, { status: 403 });
  }
  const { transferId, staffUid } = payload || {};
  if (!transferId || !staffUid) {
    return NextResponse.json({ error: '인사이동 정보가 부족합니다.' }, { status: 400 });
  }
  const transferRef = db.collection('Companies').doc(myCompany).collection('BranchTransfers').doc(transferId);
  const transferDoc = await transferRef.get();
  if (!transferDoc.exists) {
    return NextResponse.json({ error: '인사이동 요청을 찾을 수 없습니다.' }, { status: 404 });
  }
  const transferData = transferDoc.data()!;
  if (transferData.status !== 'PENDING') {
    return NextResponse.json({ error: '대기 중인 인사이동 요청만 승인할 수 있습니다.' }, { status: 409 });
  }
  if (transferData.staff_uid !== staffUid) {
    return NextResponse.json({ error: '대상 직원 정보가 일치하지 않습니다.' }, { status: 400 });
  }

  const staffRef = db.collection('Users').doc(staffUid);
  const staffDoc = await staffRef.get();
  if (!staffDoc.exists) {
    return NextResponse.json({ error: '대상 직원을 찾을 수 없습니다.' }, { status: 404 });
  }
  const staffData = staffDoc.data()!;
  if (staffData.company_code !== myCompany) {
    return NextResponse.json({ error: '같은 회사의 직원만 관리할 수 있습니다.' }, { status: 403 });
  }
  const staffRank = (typeof staffData.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, staffData.rank))
    ? (staffData.rank as RankType) : '사원';
  const staffWeight = RankWeight[staffRank] || RankWeight['사원'];
  if (!isMaster && staffWeight >= myWeight) {
    return NextResponse.json({ error: '동급 또는 상급자의 인사이동은 승인할 수 없습니다.' }, { status: 403 });
  }

  const batch = db.batch();
  batch.update(staffRef, { branch: transferData.to_branch, custom_permissions: {} });
  batch.update(transferRef, { status: 'APPROVED' });
  await batch.commit();

  return NextResponse.json({ success: true });
}

export async function handleRejectTransfer(ctx: StaffTransferContext): Promise<NextResponse> {
  const { isManagerOrAbove, payload, db, myCompany } = ctx;
  if (!isManagerOrAbove) {
    return NextResponse.json({ error: '지점장급 이상만 인사이동을 거절할 수 있습니다.' }, { status: 403 });
  }
  const { transferId } = payload || {};
  if (!transferId) return NextResponse.json({ error: '인사이동 ID가 필요합니다.' }, { status: 400 });
  const transferRef = db.collection('Companies').doc(myCompany).collection('BranchTransfers').doc(transferId);
  const transferDoc = await transferRef.get();
  if (!transferDoc.exists) {
    return NextResponse.json({ error: '인사이동 요청을 찾을 수 없습니다.' }, { status: 404 });
  }
  const transferData = transferDoc.data()!;
  if (transferData.status !== 'PENDING') {
    return NextResponse.json({ error: '대기 중인 인사이동 요청만 거절할 수 있습니다.' }, { status: 409 });
  }
  await transferRef.update({
    status: 'REJECTED',
  });
  return NextResponse.json({ success: true });
}

export async function handleRequestTransfer(ctx: StaffTransferContext): Promise<NextResponse> {
  const {
    db,
    myCompany,
    myUid,
    myData,
    myWeight,
    isMaster,
    isDirectorOrAbove,
    targetUid,
    targetData,
    targetWeight,
    payload,
  } = ctx;

  if (!isDirectorOrAbove) {
    return NextResponse.json({ error: '이사급 이상만 인사이동을 요청할 수 있습니다.' }, { status: 403 });
  }
  if (targetUid === myUid) {
    return NextResponse.json({ error: '본인을 인사이동할 수 없습니다.' }, { status: 400 });
  }
  if (!isMaster && targetWeight >= myWeight) {
    return NextResponse.json({ error: '동급 또는 상급자는 인사이동할 수 없습니다.' }, { status: 403 });
  }

  const toBranch = payload?.toBranch;
  if (!toBranch || typeof toBranch !== 'string') {
    return NextResponse.json({ error: '이동할 지점 정보가 필요합니다.' }, { status: 400 });
  }

  const hrDoc = await db.collection('Companies').doc(myCompany).collection('Settings').doc('HR').get();
  const hrData = hrDoc.exists ? hrDoc.data() : null;
  const hrBranches: string[] = Array.isArray(hrData?.branches) ? hrData.branches : [];

  const isValidBranch = hrBranches.includes(toBranch) || isHqBranch(toBranch);
  if (!isValidBranch) {
    return NextResponse.json({ error: '유효하지 않은 지점입니다.' }, { status: 400 });
  }

  const currentBranch = targetData.branch;
  const currentIsHq = !currentBranch || isHqBranch(currentBranch);
  const isSameBranch = currentIsHq ? isHqBranch(toBranch) : sameBranch(currentBranch, toBranch);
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
  const transferRecord = {
    staff_uid: targetUid,
    staff_name: targetData.user_name || '',
    from_branch: fromBranch,
    to_branch: toBranch,
    status: 'PENDING' as const,
    requested_at: FieldValue.serverTimestamp(),
    requested_by_name: myData.user_name || '',
    requested_by_uid: myUid,
  };

  await newTransferRef.set(transferRecord);
  return NextResponse.json({ success: true });
}
