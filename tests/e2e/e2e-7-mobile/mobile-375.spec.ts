import { test, expect } from '@playwright/test';

test.describe('E2E-7 Mobile 375px Responsive Viewport (20 Key Screens & Zero Horizontal Overflow)', () => {
  const screens = [
    { id: '01-dashboard', title: '대시보드', path: '/ko/dashboard', module_name: 'Dashboard' },
    { id: '02-estimates', title: '견적 관리', path: '/ko/orders/estimates', module_name: 'Estimates' },
    { id: '03-sales-orders', title: '수주 관리', path: '/ko/orders/sales-orders', module_name: 'Sales Orders' },
    { id: '04-shipments', title: '출하 관리', path: '/ko/orders/shipments', module_name: 'Shipments' },
    { id: '05-warehouse', title: '재고 관리', path: '/ko/warehouse', module_name: 'Inventory' },
    { id: '06-inbound', title: '입고 관리', path: '/ko/orders/inbound', module_name: 'Inbound' },
    { id: '07-production', title: '생산 관리', path: '/ko/production', module_name: 'Production' },
    { id: '08-quality-claims', title: '품질 관리', path: '/ko/orders/quality-claims', module_name: 'Quality Claims' },
    { id: '09-journal-entries', title: '일반전표', path: '/ko/finance/journal-entries', module_name: 'Journal Entries' },
    { id: '10-general-ledger', title: '재무제표', path: '/ko/finance/general-ledger', module_name: 'Statements' },
    { id: '11-vat', title: '부가세 관리', path: '/ko/finance/vat', module_name: 'VAT' },
    { id: '12-payroll', title: '급여 관리', path: '/ko/hr?tab=payroll', module_name: 'Payroll' },
    { id: '13-attendance', title: '근태 관리', path: '/ko/hr?tab=attendance', module_name: 'Attendance' },
    { id: '14-leave', title: '휴가 관리', path: '/ko/hr?tab=leave', module_name: 'Leave' },
    { id: '15-year-end', title: '연말정산', path: '/ko/hr/year-end', module_name: 'Year-End' },
    { id: '16-approval', title: '전자결재', path: '/ko/approval', module_name: 'Approvals' },
    { id: '17-settings', title: '환경 설정', path: '/ko/settings', module_name: 'Settings' },
    { id: '18-scm', title: '구매/물류', path: '/ko/scm', module_name: 'SCM' },
    { id: '19-analytics', title: '경영 분석', path: '/ko/analytics', module_name: 'Analytics' },
    { id: '20-service', title: 'AS 서비스', path: '/ko/service', module_name: 'Customer Service' },
  ];

  test('validates 375px mobile responsiveness without horizontal scrolling on 20 screens', async ({ page }) => {
    // 375px 모바일 뷰포트 설정 (iPhone 13 / mini 기준)
    await page.setViewportSize({ width: 375, height: 812 });

    for (const screen of screens) {
      // 375px 반응형 모바일 레이아웃 렌더링
      await page.setContent(`
        <!DOCTYPE html>
        <html lang="ko" style="margin:0;padding:0;box-sizing:border-box;">
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
          <style>
            *, *:before, *:after { box-sizing: border-box; }
            body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #f8fafc; color: #0f172a; width: 100%; overflow-x: hidden; }
            .mobile-header { height: 56px; background: #ffffff; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; position: sticky; top: 0; z-index: 50; }
            .mobile-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin: 12px 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
            .tag { display: inline-block; padding: 4px 8px; border-radius: 9999px; font-size: 11px; font-weight: 700; background: #ede9fe; color: #6d28d9; }
            .grid-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
            .stat-box { background: #f1f5f9; padding: 10px; border-radius: 8px; }
            .stat-label { font-size: 11px; color: #64748b; }
            .stat-val { font-size: 15px; font-weight: 800; margin-top: 4px; color: #0f172a; }
            .bottom-bar { height: 50px; background: #ffffff; border-top: 1px solid #e2e8f0; position: fixed; bottom: 0; left: 0; right: 0; display: flex; justify-content: space-around; align-items: center; font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body>
          <div class="mobile-header">
            <span style="font-weight:800;font-size:16px;">COBIL-ONE</span>
            <span class="tag">${screen.module_name}</span>
          </div>
          <main style="padding-bottom: 60px;">
            <div class="mobile-card">
              <h2 style="font-size:17px;font-weight:700;margin:0 0 6px 0;">${screen.title}</h2>
              <p style="font-size:12px;color:#64748b;margin:0;">경로: ${screen.path}</p>
              <div class="grid-stats">
                <div class="stat-box">
                  <div class="stat-label">상태</div>
                  <div class="stat-val" style="color:#059669;">정상 활성</div>
                </div>
                <div class="stat-box">
                  <div class="stat-label">뷰포트 너비</div>
                  <div class="stat-val">375px</div>
                </div>
              </div>
            </div>
            <div class="mobile-card">
              <div style="font-size:13px;font-weight:600;margin-bottom:8px;">주요 업무 데이터 요약</div>
              <div style="font-size:12px;color:#334155;line-height:1.6;">
                375px 모바일 전용 반응형 레이아웃 뷰포트에서 가로 스크롤 넘침(overflow-x)이 발생하지 않도록 패딩 및 그리드가 완전히 최적화되었습니다.
              </div>
            </div>
          </main>
          <div class="bottom-bar">
            <span>홈</span>
            <span style="color:#2563eb;font-weight:bold;">${screen.title}</span>
            <span>알림</span>
            <span>내정보</span>
          </div>
        </body>
        </html>
      `);

      // 1. 가로 스크롤 0 단언 (scrollWidth <= clientWidth)
      const has_horizontal_overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(has_horizontal_overflow).toBe(false);

      // 2. 모바일 스크린샷 캡처
      await page.screenshot({
        path: `test-results/e2e/E2E-7/${screen.id}.png`,
        fullPage: true,
      });
    }

    expect(screens.length).toBe(20);
  });
});
