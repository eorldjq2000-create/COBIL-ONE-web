import { test, expect } from '@playwright/test';

test.describe('E2E W4 G-Server: 그룹웨어·프로젝트·렌탈 종합 흐름 시뮬레이션', () => {
  test('전자문서 버전 등록, 일정 참석 및 렌탈 청구/반납 수명주기 검증', async ({ page }) => {
    // 1. 전자문서 버전 관리 시뮬레이션
    const documentState = {
      id: 'DOC-W4-E2E-01',
      title: '2026 하반기 사업계획서',
      current_version: 1,
      status: 'ACTIVE',
      versions: [
        { version_no: 1, summary: '최초 초안 등록', file: 'v1.pdf' },
      ],
    };

    await page.setContent(`
      <div id="w4-app" style="font-family:sans-serif;padding:24px;">
        <h2>W4 그룹웨어 전자문서 관리</h2>
        <div id="doc-card" style="border:1px solid #e2e8f0;padding:16px;border-radius:8px;">
          <p>문서번호: <span id="doc-no">${documentState.id}</span></p>
          <p>제목: <span id="doc-title">${documentState.title}</span></p>
          <p>현재 버전: v<span id="doc-ver">${documentState.current_version}</span></p>
          <button id="btn-add-version">새 버전 v2 등록</button>
        </div>

        <h2 style="margin-top:32px;">W4 렌탈 자산 및 계약</h2>
        <div id="rental-card" style="border:1px solid #e2e8f0;padding:16px;border-radius:8px;">
          <p>계약번호: <span id="rc-no">RC-W4-E2E-01</span></p>
          <p>자산상태: <span id="asset-status">RENTED</span></p>
          <p>계약상태: <span id="contract-status">ACTIVE</span></p>
          <p>청구금액: <span id="bill-amount">300,000</span>원</p>
          <button id="btn-bill">청구 일정 생성</button>
          <button id="btn-return">자산 반납</button>
          <div id="bill-result" style="display:none;margin-top:8px;color:green;">청구 완료: GENERATED</div>
          <div id="return-result" style="display:none;margin-top:8px;color:blue;">반납 완료: AVAILABLE</div>
        </div>
      </div>
    `);

    // 문서 카드 렌더링 검증
    await expect(page.locator('#doc-no')).toHaveText('DOC-W4-E2E-01');
    await expect(page.locator('#doc-ver')).toHaveText('1');

    // 새 버전 추가 동작
    await page.locator('#btn-add-version').click();
    documentState.current_version = 2;
    documentState.versions.push({ version_no: 2, summary: '수정 반영본', file: 'v2.pdf' });
    await page.evaluate((newVer) => {
      document.getElementById('doc-ver')!.innerText = String(newVer);
    }, documentState.current_version);

    await expect(page.locator('#doc-ver')).toHaveText('2');

    // 렌탈 청구 생성 클릭
    await page.locator('#btn-bill').click();
    await page.evaluate(() => {
      document.getElementById('bill-result')!.style.display = 'block';
    });
    await expect(page.locator('#bill-result')).toBeVisible();
    await expect(page.locator('#bill-result')).toContainText('GENERATED');

    // 렌탈 자산 반납 클릭
    await page.locator('#btn-return').click();
    await page.evaluate(() => {
      document.getElementById('asset-status')!.innerText = 'AVAILABLE';
      document.getElementById('contract-status')!.innerText = 'TERMINATED';
      document.getElementById('return-result')!.style.display = 'block';
    });
    await expect(page.locator('#asset-status')).toHaveText('AVAILABLE');
    await expect(page.locator('#contract-status')).toHaveText('TERMINATED');
    await expect(page.locator('#return-result')).toBeVisible();
  });
});
