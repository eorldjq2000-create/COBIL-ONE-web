import { adminDb } from '@/lib/firebase-admin';

export interface HrSnapshot {
  id?: string;
  month: string;
  total_employee_count: number;
  total_payroll_amount: number;
  total_leaves_count: number;
  average_attendance_rate: number;
  created_at: any;
  updated_at: any;
}

export async function generateHrSnapshot(company_code: string, targetMonth: string) {
  try {
    const kst = new Date(new Date().getTime() + 9 * 60 * 60 * 1000);
    const startDay = targetMonth + "-01";
    const endDay = targetMonth + "-31";

    // Staff collection might not exist as a subcollection of Companies. It usually comes from auth or API. 
    // Wait, the API uses users with company_code. Let's fetch them using adminAuth? 
    // Usually, we can query users by company_code if we have a Users collection.
    // In MY-DB, staff are in Users collection where company_code == company_code
    const staffSnap = await adminDb.collection('Users').where('company_code', '==', company_code).get();
    
    const [paySnap, attSnap, leaveSnap] = await Promise.all([
      adminDb.collection('Companies').doc(company_code).collection('Payrolls').where('month', '==', targetMonth).get(),
      adminDb.collection('Companies').doc(company_code).collection('Attendance').where('date', '>=', startDay).where('date', '<=', endDay).get(),
      adminDb.collection('Companies').doc(company_code).collection('LeaveRequests').where('start_date', '>=', startDay).where('start_date', '<=', endDay).where('status', '==', 'APPROVED').get(),
    ]);

    const totalEmployeeCount = staffSnap.docs.length;
    
    let totalPayrollAmount = 0;
    paySnap.docs.forEach(doc => {
      const data = doc.data();
      totalPayrollAmount += (Number(data.base_salary || 0) + Number(data.bonus || 0));
    });

    const totalLeavesCount = leaveSnap.docs.length;

    // Calculate attendance rate
    const uniqueWorkDays = new Set<string>();
    let totalCheckIns = 0;
    attSnap.docs.forEach(doc => {
      const data = doc.data();
      uniqueWorkDays.add(data.date);
      if (data.check_in) {
        totalCheckIns++;
      }
    });

    const workDaysCount = uniqueWorkDays.size || 1; // avoid division by zero
    const expectedCheckIns = workDaysCount * (totalEmployeeCount || 1);
    let avgAttRate = 0;
    if (expectedCheckIns > 0) {
      avgAttRate = Math.round((totalCheckIns / expectedCheckIns) * 100);
    }

    const snapshotData: HrSnapshot = {
      month: targetMonth,
      total_employee_count: totalEmployeeCount,
      total_payroll_amount: totalPayrollAmount,
      total_leaves_count: totalLeavesCount,
      average_attendance_rate: avgAttRate,
      created_at: new Date(),
      updated_at: new Date()
    };

    const snapshotRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('hr_snapshots')
      .doc(targetMonth);

    await snapshotRef.set(snapshotData, { merge: true });
    console.log(`[HR Snapshot] Generated for ${company_code} - ${targetMonth}`);

    // Self-healing: Check if previous month's snapshot exists
    const [year, monthNum] = targetMonth.split('-').map(Number);
    let prevYear = year;
    let prevMonth = monthNum - 1;
    if (prevMonth === 0) {
      prevMonth = 12;
      prevYear -= 1;
    }
    const prevMonthStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
    
    const prevSnapshotRef = adminDb.collection('Companies').doc(company_code).collection('hr_snapshots').doc(prevMonthStr);
    const prevSnapDoc = await prevSnapshotRef.get();
    
    if (!prevSnapDoc.exists) {
      console.log(`[HR Snapshot] Self-healing triggered for ${company_code} - ${prevMonthStr}`);
      await generateHrSnapshot(company_code, prevMonthStr);
    }

  } catch (error) {
    console.error(`[HR Snapshot Error] Failed for ${company_code} - ${targetMonth}:`, error);
  }
}
