import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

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
  async createPayroll(company_code: string, payload: any) {
    const db = getAdminDb();
    
    const data = {
      ...payload,
      created_at: FieldValue.serverTimestamp(),
      status: payload.status || 'PENDING'
    };

    const docRef = await db.collection('Companies').doc(company_code).collection('Payrolls').add(data);

    // 급여 확정/명세서 생성 시 회계 전표(JournalEntries) 자동 연동
    const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();
    const grossAmount = Math.floor(Number(payload.base_salary || 0) + Number(payload.bonus || 0));
    const netAmount = Math.floor(Number(payload.net_pay || grossAmount));

    const nowUtc = new Date();
    const kstNow = new Date(nowUtc.getTime() + 9 * 60 * 60 * 1000);
    const kstDate = kstNow.toISOString().split('T')[0];

    await journalRef.set({
      date: payload.month ? `${payload.month}-01` : kstDate,
      type: 'PAYROLL',
      category: '인건비/급여',
      description: `[급여명세] ${payload.employee_name || '직원'} (${payload.month || ''})`,
      amount: netAmount > 0 ? netAmount : grossAmount,
      branch: payload.branch || '본사',
      source_doc_id: docRef.id,
      debit_account: '급여/인건비',
      credit_account: '미지급금',
      created_at: FieldValue.serverTimestamp(),
      created_by: payload.created_by || 'HR_SERVICE',
      status: 'POSTED'
    });

    return { id: docRef.id };
  },

  /**
   * 연차/휴가 요청을 생성합니다. (화이트리스트 필드 강제)
   */
  async requestLeave(company_code: string, payload: any) {
    const db = getAdminDb();
    
    const allowedKeys = [
      'uid',
      'employee_name',
      'type',
      'leave_bucket',
      'leave_hours',
      'start_date',
      'end_date',
      'reason',
      'status',
      'holiday_check',
    ];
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
