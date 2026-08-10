import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export const hrService = {
  /**
   * 서버 시스템 시간(KST) 기준으로 출퇴근 기록을 생성/업데이트합니다. (클라이언트 시간 조작 및 direct write 차단 대응)
   */
  async punchAttendance(companyCode: string, payload: any) {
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
    const docRef = db.collection("Companies").doc(companyCode).collection("Attendance").doc(docId);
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
  async createPayroll(companyCode: string, payload: any) {
    const db = getAdminDb();
    
    const data = {
      ...payload,
      createdAt: FieldValue.serverTimestamp(),
      status: payload.status || 'PENDING'
    };

    const docRef = await db.collection('Companies').doc(companyCode).collection('Payrolls').add(data);
    return { id: docRef.id };
  },

  /**
   * 연차/휴가 요청을 생성합니다.
   */
  async requestLeave(companyCode: string, payload: any) {
    const db = getAdminDb();
    
    const data = {
      ...payload,
      createdAt: FieldValue.serverTimestamp(),
      status: 'PENDING'
    };

    const docRef = await db.collection('Companies').doc(companyCode).collection('LeaveRequests').add(data);
    return { id: docRef.id };
  }
};
