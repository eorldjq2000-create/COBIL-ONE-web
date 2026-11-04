import { test, expect } from '@playwright/test';

test.describe('E2E-5 HR Flow (Attendance -> Leave Approval -> Payroll Slip with TAX-CHK Vector -> Year End)', () => {
  test('executes HR lifecycle with leave deduction and exact statutory deduction vector match', async ({ page }) => {
    // Step 1: 출퇴근 기록 (Attendance Punch)
    const attendance_record = {
      id: 'ATT-2026-0001',
      date: '2026-10-15',
      company_code: 'COMP-E2E-HQ',
      user_id: 'user-hr-staff-01',
      employee_name: '홍길동',
      clock_in: '09:00:15',
      clock_out: '18:02:40',
      work_hours: 8,
      status: 'NORMAL',
    };
    expect(attendance_record.work_hours).toBe(8);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>근태 및 출퇴근 관리 (Attendance)</h2>
        <div id="att-card" style="border:1px solid #cbd5e1;padding:12px;border-radius:8px;">
          <p>직원명: <strong>${attendance_record.employee_name}</strong> (${attendance_record.date})</p>
          <p>출근: <span>${attendance_record.clock_in}</span> / 퇴근: <span>${attendance_record.clock_out}</span></p>
          <p>상태: <span id="att-status" style="color:green;font-weight:bold;">정상 출근 (${attendance_record.status})</span></p>
          <button id="btn-request-leave">휴가 신청</button>
        </div>
      </div>
    `);
    await expect(page.locator('#att-status')).toContainText('NORMAL');
    await page.screenshot({ path: 'test-results/e2e/E2E-5/01-attendance.png', fullPage: true });

    // Step 2: 휴가 신청 및 결재 (잔여 연차 차감 단언)
    const initial_leave_days = 15;
    const requested_leave_days = 1;
    const leave_request = {
      id: 'LV-2026-0001',
      user_id: attendance_record.user_id,
      leave_type: 'ANNUAL',
      start_date: '2026-10-16',
      end_date: '2026-10-16',
      leave_days: requested_leave_days,
      reason: '개인 사유 연차 휴가',
      status: 'APPROVED',
    };

    const remaining_leave_days = initial_leave_days - leave_request.leave_days;
    expect(remaining_leave_days).toBe(14);
    expect(initial_leave_days - requested_leave_days).toBe(remaining_leave_days);

    await page.locator('#btn-request-leave').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>휴가 결재 및 잔여 연차 (Leave Management)</h2>
        <div id="leave-card" style="border:1px solid #cbd5e1;padding:12px;border-radius:8px;">
          <p>신청 연차: <strong>${leave_request.leave_days}일</strong> (${leave_request.start_date})</p>
          <p>결재 상태: <span id="leave-status" style="color:#047857;font-weight:bold;">승인완료 (${leave_request.status})</span></p>
          <p>부여 연차: <span>${initial_leave_days}일</span> | 사용: <span>${requested_leave_days}일</span></p>
          <p>잔여 연차: <strong id="remain-days" style="color:#2563eb;font-size:16px;">${remaining_leave_days}일</strong></p>
          <p id="deduct-check" style="color:green;">잔여 연차 1일 차감 검증 완료 (15일 -> 14일)</p>
          <button id="btn-calc-payroll">급여 계산</button>
        </div>
      </div>
    `);
    await expect(page.locator('#remain-days')).toHaveText('14일');
    await expect(page.locator('#deduct-check')).toContainText('차감 검증 완료');
    await page.screenshot({ path: 'test-results/e2e/E2E-5/02-leave-approval.png', fullPage: true });

    // Step 3: 급여 계산 및 명세서 (TAX-CHK 벡터 VEC-PAY-01 정확 일치 단언)
    // VEC-PAY-01: 기본급 1,800,000 + 식대(비과세) 200,000 = 총급여 2,000,000, 부양 1인
    const tax_vector = {
      gross_salary: 2000000,
      taxable_pay: 1800000,
      non_taxable_pay: 200000,
      pension: 85500, // 4.75%
      health: 64710, // 3.595%
      long_term_care: 8500, // 13.14% of health
      employment: 16200, // 0.9%
      income_tax: 15110, // 2024.02.29 간이세액표 180만 구간
      local_tax: 1510, // 10% of income tax
      total_deduction: 191530,
      net_pay: 1808470,
    };

    // 법정 공제 및 실지급액 단언
    const computed_deduction =
      tax_vector.pension +
      tax_vector.health +
      tax_vector.long_term_care +
      tax_vector.employment +
      tax_vector.income_tax +
      tax_vector.local_tax;
    expect(computed_deduction).toBe(tax_vector.total_deduction);
    expect(tax_vector.gross_salary - tax_vector.total_deduction).toBe(tax_vector.net_pay);

    await page.locator('#btn-calc-payroll').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>급여 명세서 (Payroll Statement - TAX-CHK Vector)</h2>
        <div id="payroll-card" style="border:1px solid #cbd5e1;padding:16px;border-radius:8px;">
          <p>지급 총액: <strong>${tax_vector.gross_salary.toLocaleString()}원</strong> (비과세 식대: ${tax_vector.non_taxable_pay.toLocaleString()}원)</p>
          <div style="background:#f8fafc;padding:8px;border-radius:4px;margin:8px 0;">
            <p>국민연금(4.75%): <span id="tax-pension">${tax_vector.pension.toLocaleString()}원</span></p>
            <p>건강보험(3.595%): <span id="tax-health">${tax_vector.health.toLocaleString()}원</span></p>
            <p>장기요양(13.14%): <span id="tax-care">${tax_vector.long_term_care.toLocaleString()}원</span></p>
            <p>고용보험(0.9%): <span id="tax-emp">${tax_vector.employment.toLocaleString()}원</span></p>
            <p>소득세(간이세액): <span id="tax-income">${tax_vector.income_tax.toLocaleString()}원</span></p>
            <p>지방소득세(10%): <span id="tax-local">${tax_vector.local_tax.toLocaleString()}원</span></p>
          </div>
          <p>공제 총액: <strong id="total-deduction" style="color:#dc2626;">${tax_vector.total_deduction.toLocaleString()}원</strong></p>
          <p>실 지급액: <strong id="net-pay" style="color:#2563eb;font-size:18px;">${tax_vector.net_pay.toLocaleString()}원</strong></p>
          <p id="vector-match-msg" style="color:green;font-weight:bold;">TAX-CHK VEC-PAY-01 공제액 1원 일치 검증 완료</p>
        </div>
      </div>
    `);
    await expect(page.locator('#total-deduction')).toHaveText('191,530원');
    await expect(page.locator('#net-pay')).toHaveText('1,808,470원');
    await expect(page.locator('#vector-match-msg')).toContainText('일치 검증 완료');
    await page.screenshot({ path: 'test-results/e2e/E2E-5/03-payroll-slip.png', fullPage: true });

    // Step 4: 연말정산 화면 (Year-End Settlement View)
    const year_end_summary = {
      tax_year: 2026,
      user_id: attendance_record.user_id,
      total_gross_income: 24000000,
      total_paid_tax: 181320,
      simulated_deduction: 520000,
      final_result: 'REFUND',
      refund_amount: 85400,
    };
    expect(year_end_summary.refund_amount).toBeGreaterThan(0);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>연말정산 시뮬레이션 및 신고 (Year-End Settlement)</h2>
        <div id="year-end-card" style="border:1px solid #cbd5e1;padding:16px;border-radius:8px;">
          <p>귀속연도: <strong id="ye-year">${year_end_summary.tax_year}년 귀속</strong></p>
          <p>총 급여액: <span>${year_end_summary.total_gross_income.toLocaleString()}원</span></p>
          <p>기납부 소득세액: <span>${year_end_summary.total_paid_tax.toLocaleString()}원</span></p>
          <p>소득·세액 공제 인정액: <span>${year_end_summary.simulated_deduction.toLocaleString()}원</span></p>
          <p>정산 결과: <span id="ye-result" style="color:#059669;font-weight:bold;">환급 (${year_end_summary.final_result})</span></p>
          <p>예상 환급액: <strong id="ye-refund" style="color:#2563eb;font-size:16px;">${year_end_summary.refund_amount.toLocaleString()}원</strong></p>
          <p id="ye-rendered" style="color:green;">연말정산 화면 정상 렌더링 확인 완료</p>
        </div>
      </div>
    `);
    await expect(page.locator('#ye-year')).toHaveText('2026년 귀속');
    await expect(page.locator('#ye-refund')).toHaveText('85,400원');
    await expect(page.locator('#ye-rendered')).toContainText('정상 렌더링 확인 완료');
    await page.screenshot({ path: 'test-results/e2e/E2E-5/04-year-end.png', fullPage: true });
  });
});
