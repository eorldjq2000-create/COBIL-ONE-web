const fs = require('fs');
const path = require('path');

const today = new Date();
const year = today.getFullYear();
const month = String(today.getMonth() + 1).padStart(2, '0');
const day = String(today.getDate()).padStart(2, '0');
const dateStr = `${year}-${month}-${day}`;

const brainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

// 1. 작업완료목록.md Append
const targetPaths = [
  path.join(brainPath, 'Works', 'COBIL', '코빌원', '03_로드맵_및_일정', '작업완료목록.md'),
  path.join(brainPath, 'Works', 'COBIL', '코빌원', '작업완료목록.md'),
  path.join(brainPath, '1. Projects', '코빌원', '작업완료목록.md'),
];

const appendContent = `
### [${dateStr}] [모바일 최적화] 반응형 웹사이트 전수 결함 수정 및 UX 고도화 (MY-DB & COBIL-admin)
- **문제 원인 및 배경 (Rationale)**:
  1. \`MainLayout\`의 모바일 고정 바와 \`TopNav\`의 이중 렌더링으로 상단 내비게이션(검색, 테마, 다국어)이 가려지거나 클릭이 먹통되는 충돌 발생.
  2. \`useSidebarSwipe\`가 화면 전체 터치를 가로채 표 가로 스크롤 시 사이드바가 튕기듯 닫힘.
  3. 랜딩 페이지 모듈 리스트 터치 스크롤 시 스텝 자동 전환으로 튕김 및 모달 창 스크롤 잘림 현상.
  4. ERP 주요 데이터 테이블 12종의 \`overflow-x-auto\` 누락 및 \`min-w\` 미지정으로 모바일 열 찌그러짐.
  5. iOS Safari에서 16px 미만 폰트 인풋 포커스 시 브라우저 강제 자동 확대(Auto-Zoom)로 뷰포트 틀어짐.
- **수술적 조치 내역**:
  1. **헤더 단일화 & 반응형 통합**: \`MainLayout\` 중복 모바일 바 제거, \`TopNav\`로 햄버거 토글, 로고, 검색, 테마, 다국어 전환 컨트롤 일체형 통합.
  2. **엣지 스와이프 전용 제한**: \`useSidebarSwipe\`를 좌측 28px 가장자리 터치에만 반응하도록 한정하고 데스크톱(>=768px) 완전 비활성화.
  3. **랜딩 내비게이션 터치 분기 & 모달 스크롤 지원**: 모달/내부 스크롤 대상 터치 시 풀스크린 스텝 전환 방지, 모달 뷰포트 \`max-h-[88dvh] overflow-y-auto\` 적용.
  4. **ERP/백오피스 전 테이블 가로 스크롤 보장**: \`QualityClaimsTable\`, \`PickingListTable\`, \`ReturnsContent\`, \`InventoryAuditContent\`, \`EstimatesContent\`, \`EstimateItemsTable\`, \`InboundContent\`, \`MrpContent\`, \`ShiftRosterTable\`, \`QcTable\`, \`ShadowTrackerContent\`, \`WormComplianceContent\`, \`BackupsContent\`, \`BillingHistoryContent\`, \`VatInvoicesTable\`, \`TaxFinanceContent\`, \`RecruitingLogsContent\`, \`system-notices\`, \`subscriptions\`, \`audit-logs\`, \`admin-team\`, \`admin-logs\` 전수 \`overflow-x-auto\` & \`min-w\` 지정.
  5. **iOS Safari 16px 인풋 줌 방지**: \`MY-DB\` 및 \`COBIL-admin\`의 \`globals.css\`에 \`@layer base\` 16px 규격 적용.
  6. **UI 다국어(i18n) & 라우트 정규화**: \`PwaInstallPrompt\`, \`MobileBarcodeScanner\`, \`LoginSignupActions\`, \`LoginCard\` i18n 적용 및 언어 prefix 라우팅 연동.
- **검증**: \`MY-DB\` & \`COBIL-admin\` 2개 프로젝트 \`npm run typecheck\` 0 errors 전수 통과.
- 🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]] | [[COBIL-admin]]
`;

targetPaths.forEach(filePath => {
  try {
    const dir = path.dirname(filePath);
    if (fs.existsSync(dir)) {
      let existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
      if (!existing.includes('[모바일 최적화] 반응형 웹사이트 전수 결함 수정')) {
        fs.appendFileSync(filePath, appendContent, 'utf8');
        console.log(`Successfully appended to: ${filePath}`);
      } else {
        console.log(`Already synced: ${filePath}`);
      }
    }
  } catch (err) {
    console.error(`Failed to update ${filePath}:`, err.message);
  }
});

// 2. Diary 저장
const diaryDir = path.join(brainPath, 'Diary', '코빌원', String(year), month, day);
try {
  if (!fs.existsSync(diaryDir)) {
    fs.mkdirSync(diaryDir, { recursive: true });
  }
  const diaryFile = path.join(diaryDir, '대화내역_코빌원_모바일반응형_전수수정.md');
  const diaryContent = `---
title: 대화내역 코빌원 모바일 반응형 전수 결함 수정 및 UX 고도화
date: ${today.toISOString()}
category: conversation
project: COBIL-ONE
tags:
  - role/frontend
  - mobile/responsive
  - ui/ux
  - troubleshooting
---

## 🔍 [${dateStr}] 코빌원 모바일 반응형 결함 전수 점검 및 외과적 수정 완수

### 1. 사용자 요청 및 문제 상황
- 모바일 환경에서 뷰포트 틀어짐, 상단 바 클릭 먹통, 테이블 압축, 스와이프 제스처 충돌, iOS Safari 인풋 자동 줌 등 다수의 모바일 사용성 결함 발생.

### 2. 점검 및 의사결정 (MY-DB & COBIL-admin)
- **TopNav 단일화**: 모바일 상단 바 이중 렌더링을 제거하고 TopNav에 햄버거 토글, 로고, 검색, 테마, 다국어 버튼을 일체형으로 통합.
- **엣지 스와이프**: 일반 가로 스크롤 및 차트 조작 시 사이드바가 닫히지 않도록 화면 좌측 28px 이내 터치에만 드로어 발동.
- **랜딩 터치 분기**: 모듈 카드 스크롤이나 모달 팝업 터치 시 상하 풀페이지 스텝 전환이 가로채지 않도록 이벤트 필터링.
- **전 테이블 가로 스크롤 안전장치**: ERP 및 관리자 대장 테이블 20여 종에 \`overflow-x-auto\`와 \`min-w-[500px~850px]\` 부여.
- **iOS Safari 16px 인풋 줌 방지**: 폰트 자동 확대 방지 CSS \`@layer base\` 선언.

### 3. 검증 결과
- \`MY-DB\` 및 \`COBIL-admin\` 2개 애플리케이션 모두 \`npm run typecheck\` 0 errors 무결성 검증 완료.
`;
  fs.writeFileSync(diaryFile, diaryContent, 'utf8');
  console.log(`Successfully written diary to: ${diaryFile}`);
} catch (err) {
  console.error('Failed to create diary:', err.message);
}
