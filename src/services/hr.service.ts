import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { buildPayrollJournal } from './hr/payrollJournal';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { docBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';

export const hrService = {
  /**
   * 서버 시스템 시간(KST) 기준으로 출퇴근 기록을 생성/업데이트합니다. (클라이언트 시간 조작 및 direct write 차단 대응)
   */
  async punchAttendance(company_code: string, payload: any) {
    const db = getAdminDb();
    
    // KST (+9 hours) calculation on server
    const nowUtc = new Date();
    const kstNow = new Date(nowUtc.getTime() + 9 * 60 * 60 * 1000);

    // Cross-midnight workdate binding (00:00 ~ 06:00 binds to previous date)
    const hour = kstNow.getUTCHours();
    const dateObj = new Date(kstNow.getTime());
    if (hour < 6) {
      dateObj.setUTCDate(dateObj.getUTCDate() - 1);
    }
    const workDate = dateObj.toISOString().split("T")[0];
    const timeStr = kstNow.toISOString().split("T")[1].slice(0, 5); // HH:mm

    const uid = payload.uid;
    if (!uid) {
      throw new Error("Missing uid in payload");
    }

    const docId = `${uid}_${workDate}`;
    const docRef = db.collection("Companies").doc(company_code).collection("Attendance").doc(docId);
    const existingSnap = await docRef.get();

    if (!existingSnap.exists || !existingSnap.data()?.check_in) {
      // Clock In (출근)
      const data = {
        uid,
        user_id: uid,
        employee_name: payload.employee_name || payload.user_name || "직원",
        user_name: payload.employee_name || payload.user_name || "직원",
        date: workDate,
        work_date: workDate,
        check_in: timeStr,
        check_in_time: timeStr,
        check_out: null,
        check_out_time: null,
        branch_id: payload.branch_id || payload.selectedBranch || null,
        override_reason: payload.override_reason || null,
        status: "NORMAL",
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      };
      await docRef.set(data, { merge: true });
    } else {
      // Clock Out (퇴근)
      const data = {
        check_out: timeStr,
        check_out_time: timeStr,
        status: "NORMAL",
        updated_at: FieldValue.serverTimestamp(),
      };
      await docRef.set(data, { merge: true });
    }

    return { id: docId };
  },

  /**
   * 서버 측에서 마스터 DB 기준으로 급여를 계산하여 조작을 방지합니다.
   */
  async createPayroll(
    company_code: string,
    payload: any,
    options?: { docId?: string; hasFinanceSubscription?: boolean; actor?: any; branch_uid?: string }
  ) {
    const db = getAdminDb();
    const toInt = (val: any) => Math.floor(Number(val) || 0);

    // 총지급 = base_salary + bonus + meals + car_allowance + child_allowance + tenure_allowance + other_allowance
    const grossFields = ['base_salary', 'bonus', 'meals', 'car_allowance', 'child_allowance', 'tenure_allowance', 'other_allowance'];
    const grossAmount = grossFields.reduce((sum, k) => sum + toInt(payload[k]), 0);

    // 공제 = 7개 공제 항목 중 하나라도 0 이 아니면 그 합, 모두 0 이면 deduction 필드 (알바·프리·간편 입력 모달은 합계만 보낸다)
    const deductionFields = ['health', 'long_term_care', 'pension', 'employment', 'income_tax', 'local_tax', 'other_deduction'];
    const hasIndividualDeduction = deductionFields.some((k) => toInt(payload[k]) !== 0);
    const deductionAmount = hasIndividualDeduction
      ? deductionFields.reduce((sum, k) => sum + toInt(payload[k]), 0)
      : toInt(payload.deduction);

    if (grossAmount <= 0) {
      const err: any = new Error('총지급액은 0보다 커야 합니다.');
      err.status = 400;
      throw err;
    }

    if (deductionAmount > grossAmount) {
      const err: any = new Error('공제액은 총지급액을 초과할 수 없습니다.');
      err.status = 400;
      throw err;
    }

    const expectedNetPay = grossAmount - deductionAmount;
    const netPayGiven = payload.net_pay !== undefined && payload.net_pay !== null && payload.net_pay !== '';

    // net_pay 가 주어졌으면 총지급-공제와 원 단위로 같아야 함(다르면 400), 없으면 서버가 총지급-공제로 계산해 명세서에 저장
    if (netPayGiven && toInt(payload.net_pay) !== expectedNetPay) {
      const err: any = new Error('총지급액에서 공제액을 차감한 금액이 실지급액(net_pay)과 일치하지 않습니다.');
      err.status = 400;
      throw err;
    }

    const netPay = expectedNetPay;

    const postingMode = await getPostingMode(db, company_code);

    const docRef = options?.docId
      ? db.collection('Companies').doc(company_code).collection('Payrolls').doc(options.docId)
      : db.collection('Companies').doc(company_code).collection('Payrolls').doc();

    const hasFinance = options?.hasFinanceSubscription === true;
    let journalRef: any = null;
    let parsedJournal: any = null;

    if (hasFinance) {
      journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();
      const isValidMonth = typeof payload.month === 'string' && /^\d{4}-\d{2}$/.test(payload.month);
      const dateStr = isValidMonth ? `${payload.month}-01` : toKstDateString();
      await assertMonthOpen(db, company_code, dateStr);
      parsedJournal = buildPayrollJournal({
        payrollId: docRef.id,
        gross: grossAmount,
        deduction: deductionAmount,
        netPay,
        status: resolveEntryStatus(postingMode, 'AUTO'),
        uid: payload.created_by || 'HR_SERVICE',
        date: dateStr,
        employeeName: payload.employee_name || '직원',
        month: payload.month || '',
        branch: payload.branch || '본사',
      });
    }

    const payrollData = {
      ...payload,
      net_pay: netPay,
      created_at: FieldValue.serverTimestamp(),
      status: payload.status || 'PENDING',
      ...(journalRef ? { journal_entry_id: journalRef.id } : {}),
    };

    const batch = db.batch();
    if (options?.docId) {
      batch.create(docRef, payrollData);
    } else {
      batch.set(docRef, payrollData);
    }
    if (journalRef && parsedJournal) {
      const branchUid = docBranchUid({
        source: payload,
        actor: options?.actor ?? options?.branch_uid ?? (payload.created_by ? await resolveActorBranchUid(db, company_code, payload.created_by) : undefined),
      });
      batch.set(journalRef, {
        ...parsedJournal,
        created_at: FieldValue.serverTimestamp(),
        branch_uid: branchUid,
      });
    }

    await batch.commit();

    return { id: docRef.id, journalId: journalRef?.id };
  },

  /**
   * 연차/휴가 요청을 생성합니다. (화이트리스트 필드 강제)
   */
  async requestLeave(company_code: string, payload: any) {
    const db = getAdminDb();
    
    const allowedKeys = ['uid', 'employee_name', 'type', 'leave_bucket', 'leave_hours', 'start_date', 'end_date', 'reason', 'status', 'holiday_check'];
    const safeData: any = {};
    for (const key of allowedKeys) {
      if (payload[key] !== undefined) {
        safeData[key] = payload[key];
      }
    }
    safeData.status = 'PENDING';
    safeData.created_at = FieldValue.serverTimestamp();

    const docRef = await db.collection('Companies').doc(company_code).collection('LeaveRequests').add(safeData);
    return { id: docRef.id };
  }
};
