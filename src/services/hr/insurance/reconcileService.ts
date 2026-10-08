import { adminDb } from '@/lib/firebaseAdmin';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import {
  isRestrictedWorkType,
  isValidDateString,
} from '@/lib/hr/insurance/eventRules.logic';
import type { InsuranceEvent } from '@/lib/hr/insurance/types';

export async function reconcileInsurance(
  company_code: string,
  userData: any
): Promise<{
  success: boolean;
  count: number;
}> {
  const companyDoc = adminDb.collection('Companies').doc(company_code);

  const [usersSnap, statusesSnap, eventsSnap] = await Promise.all([
    adminDb.collection('Users').where('company_code', '==', company_code).get(),
    companyDoc.collection('InsuranceStatuses').get(),
    companyDoc.collection('InsuranceEvents').get(),
  ]);

  const targetUsers: Array<{
    uid: string;
    name: string;
    joinDate: string;
    branch_uid?: string;
  }> = [];
  const currentCompanyUserUids = new Set<string>();

  for (const doc of usersSnap.docs) {
    const data = doc.data();
    const uid = doc.id;
    const isApproved = Boolean(data.is_approved);
    const isRestricted = isRestrictedWorkType(data.work_type);

    if (isApproved && !isRestricted) {
      targetUsers.push({
        uid,
        name: data.name || data.user_name || '',
        joinDate: data.join_date || toKstDateString(),
        branch_uid: data.branch_uid,
      });
    }
    if (isApproved) {
      currentCompanyUserUids.add(uid);
    }
  }

  const existingStatusMap = new Map<string, any>();
  for (const doc of statusesSnap.docs) {
    existingStatusMap.set(doc.id, doc.data());
  }

  const existingEventIds = new Set<string>(eventsSnap.docs.map((d: any) => d.id));
  const newEvents: InsuranceEvent[] = [];
  const writePromises: Promise<any>[] = [];
  const eventsCol = companyDoc.collection('InsuranceEvents');

  // Case A: Users with no InsuranceStatuses -> ACQUIRE draft
  for (const user of targetUsers) {
    if (!existingStatusMap.has(user.uid)) {
      const eventDate = isValidDateString(user.joinDate)
        ? user.joinDate
        : toKstDateString();
      const eventId = `ACQUIRE_${user.uid}_${eventDate}`;

      if (!existingEventIds.has(eventId)) {
        const eventData: InsuranceEvent = {
          id: eventId,
          type: 'ACQUIRE',
          uid: user.uid,
          employee_name: user.name,
          event_date: eventDate,
          reason_code: '',
          source: 'RECONCILE',
          filing_state: 'DRAFT',
          layoutVerified: false,
          branch_uid: docBranchUid({
            source: { branch_uid: user.branch_uid },
            actor: userData,
          }),
          created_at: toKstDateTimeString(),
        };

        newEvents.push(eventData);
        existingEventIds.add(eventId);
        writePromises.push(eventsCol.doc(eventId).create(eventData));
      }
    }
  }

  // Case B: ACTIVE status with no current user in company -> LOSE draft
  const todayKst = toKstDateString();
  for (const [uid, statusData] of existingStatusMap.entries()) {
    if (statusData?.state === 'ACTIVE' && !currentCompanyUserUids.has(uid)) {
      const eventId = `LOSE_${uid}_${todayKst}`;

      if (!existingEventIds.has(eventId)) {
        const eventData: InsuranceEvent = {
          id: eventId,
          type: 'LOSE',
          uid,
          employee_name: statusData.employee_name || '',
          event_date: todayKst,
          reason_code: '',
          source: 'RECONCILE',
          filing_state: 'DRAFT',
          layoutVerified: false,
          branch_uid: docBranchUid({
            source: { branch_uid: statusData.branch_uid },
            actor: userData,
          }),
          created_at: toKstDateTimeString(),
        };

        newEvents.push(eventData);
        existingEventIds.add(eventId);
        writePromises.push(eventsCol.doc(eventId).create(eventData));
      }
    }
  }

  if (writePromises.length > 0) {
    await Promise.all(writePromises);
  }

  console.log(
    `[Reconcile] Completed for company ${company_code}: created ${newEvents.length} events`
  );

  return {
    success: true,
    count: newEvents.length,
  };
}
