const fs = require('fs');

function appendWithIdempotency(filePath, newText) {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, newText, 'utf8');
    return;
  }
  const content = fs.readFileSync(filePath, 'utf8');
  if (!content.includes(newText.trim().substring(0, 50))) { // basic idempotency
    fs.appendFileSync(filePath, '\n' + newText, 'utf8');
  }
}

const donePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md';
const nextPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\다음작업일정.md';

let nextContent = fs.existsSync(nextPath) ? fs.readFileSync(nextPath, 'utf8') : '';
nextContent = nextContent.replace(/- \[ \] 영업 대시보드 하단 여백.*/g, '');
fs.writeFileSync(nextPath, nextContent, 'utf8');

const doneUpdate = `
### 2026-07-20: 영업 대시보드 하단 여백 및 사이드바 메뉴 연결 수정
- **대화 및 의사결정 맥락**: "수주 밑에 있는 메뉴들이 연결이 안 된 것 같다", "바닥 여유공간을 줘라"는 피드백. 기존 URL 파라미터 기반 메뉴 라우팅이 \`/sales/[[...slug]]\` 라우팅 개편과 맞지 않아 발생한 문제 확인. \`SidebarMenuList.tsx\`의 href를 올바르게 연결하여 해결. 또한 모든 영업 프레임 컨테이너(Dashboard, Orders, Collections 등) 하단에 \`pb-32\`를 추가하여 모바일이나 플로팅 요소 하단에 여유 공간(바닥 여백) 확보.
- **조치 사항**: \`SidebarMenuList.tsx\` 메뉴 연결 업데이트, \`SalesDashboardFrame.tsx\` 등 주요 컴포넌트에 패딩 값 조정. \`SalesCollectionsFrame.tsx\` 빈 화면 버그(null 반환)도 함께 수정 완료.
`;
appendWithIdempotency(donePath, doneUpdate);

const salesPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\01_시스템_모듈\\영업_모듈.md';
const salesUpdate = `
### [Update: 2026-07-20] 사이드바 메뉴 동기화 및 레이아웃 바닥 여백(pb-32) 추가
- **배경**: 영업 하위 메뉴(수주/발주 등록, 수금 관리 등) 클릭 시 화면이 전환되지 않는 버그 및 대시보드 하단 스크롤 여백 부족 피드백 접수.
- **조치 및 의사결정**: 
  - \`/sales/[[...slug]]\` 경로 개편에 따라 기존 \`?tab=\` 파라미터로 된 사이드바 하위 메뉴의 링크들을 \`/sales/orders\`, \`/sales/collections\` 등으로 완벽히 동기화 매핑.
  - \`SalesOrdersFrame\`이 폼과 리스트를 함께 포함하는 통합 뷰로 리팩토링됨에 따라 사이드바 메뉴 이름을 "수주/발주 통합 관리"로 세련되게 정리.
  - 모든 \`Frame\` 컴포넌트 최상단 컨테이너에 \`pb-32\` 속성을 부여하여 사용자가 스크롤을 끝까지 내렸을 때 답답함이 없도록 UI 여백 개선.
  - 기존 \`null\`을 반환하여 백지로 보이던 \`SalesCollectionsFrame\` 컴포넌트를 복구하여 수금 탭 정상 노출.
`;
appendWithIdempotency(salesPath, salesUpdate);
console.log("Obsidian updated successfully.");
