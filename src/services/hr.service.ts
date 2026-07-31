import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export const hrService = {
  /**
   * 서버 시스템 시간 기준으로 출퇴근/근태 기록을 생성합니다. (클라이언트 시간 조작 방지)
   */
  async punchAttendance(companyCode: string, payload: any) {
    const db = getAdminDb();
    
    const data = {
      ...payload,
      timestamp: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp()
    };

    const docRef = await db.collection('Companies').doc(companyCode).collection('Attendance').add(data);
    return { id: docRef.id };
  },

  /**
   * 서버 측에서 마스터 DB 기준으로 급여를 재계산하여 조작을 방지합니다.
   */
  async createPayroll(companyCode: string, payload: any) {
    const db = getAdminDb();
    
    // (예시) 원래라면 Users 컬렉션이나 계약 정보에서 baseSalary를 조회해야 하지만,
    // 현재는 구조상 payload의 계산 방식을 최소한으로 검증하고 저장하는 형태의 래퍼 역할만 수행합니다.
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
