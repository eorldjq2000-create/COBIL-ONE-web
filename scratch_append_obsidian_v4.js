const fs = require('fs');
const path = require('path');

const nextWorkPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\다음작업일정.md';
const completedWorkPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md';

const nextWorkContent = `
### [Epic] 생산/수주/물류 모듈 8개 유령 페이지 라우팅 연동
- **작업 목표**: MES 대시보드, 생산계획(MPS), BOM 관리, 공정 관리, WMS 창고 대시보드, 재고 관리, 수주 관리, 구매/발주 메뉴에 해당하는 8개 유령 페이지 라우팅을 실제 존재하는 폴더명으로 링크 연동하고 다국어 키를 주입.
`;

const completedContent = `
### 🎯 회계/세무 대시보드 통합 및 Recharts 시각화 완료
- **작업 목표**: \`/finance\` 메인 대시보드 내에 \`finance/expenses\` 하위 요약 정보를 병합하고 매출 총이익률 그래프 구현.
- **수행 내역**:
  - \`src/app/finance/page.tsx\` 내부 Frame 1에 \`recharts\` 라이브러리를 활용한 \`LineChart\` 추가 완료 (SSR Hydration 에러 방지를 위한 \`mounted\` state 방어 처리).
  - Frame 2에 \`ExpenseCalendarTab\` 통합 및 Frame 5에 \`TaxRuleEngine\` 컴포넌트 이식(감가상각, 가산세, IFRS18 룰 엔진 분리).
  - \`/finance/expenses\` 페이지 접속 시 \`/finance?tab=expenses\`로 Next.js 서버사이드 \`redirect\` 처리.
  - \`SidebarMenuList.tsx\` 내부 캘린더 URL을 \`?tab=expenses\` 쿼리로 변경하여 오토 스크롤(Snap) 정상 트리거 연동.
- **의사결정 및 대화 요약**:
  - 기존 하드코딩된 더미 데이터를 걷어내면서, 두 개로 분리된 사이드바 메뉴가 사용자 동선상 복잡하다는 판단하에 스크롤 스냅 기반의 단일 대시보드로 통폐합하기로 협의했습니다.
  - \`recharts\` 사용 시 Next.js App Router 환경에서 창 크기 측정이나 렌더 트리 불일치로 인한 Hydration 오류가 발생하므로 클라이언트 마운트 이후에만 렌더링되도록 팩트체크 후 구현했습니다.
🔗 **Related**: [[00. COBIL 전사 마스터 허브]] | [[코빌원]]
`;

function appendSafely(filePath, contentToAppend) {
    let fileContent = '';
    if (fs.existsSync(filePath)) {
        fileContent = fs.readFileSync(filePath, 'utf8');
    }
    
    // Check if the signature string exists to guarantee idempotency
    const signature = contentToAppend.split('\n').find(line => line.trim().startsWith('### '));
    if (fileContent.includes(signature.trim())) {
        console.log(`Already appended to ${filePath}`);
        return;
    }

    fs.appendFileSync(filePath, '\n' + contentToAppend, 'utf8');
    console.log(`Successfully appended to ${filePath}`);
}

appendSafely(nextWorkPath, nextWorkContent);
appendSafely(completedWorkPath, completedContent);
