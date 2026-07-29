const fs = require('fs');

const completedPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
let completedContent = fs.readFileSync(completedPath, 'utf8');

// Modify the incorrect claim
if (completedContent.includes('- [x] **[UI/UX] 스마트 영업 & 수주 메인 대시보드 (`/sales`)**: 100dvh 스크롤 스냅 숏츠형 뷰로 전면 개편 완료')) {
    completedContent = completedContent.replace(
        '- [x] **[UI/UX] 스마트 영업 & 수주 메인 대시보드 (`/sales`)**: 100dvh 스크롤 스냅 숏츠형 뷰로 전면 개편 완료 (파일 200줄 분할 규격 준수, 모바일 가상 키보드 스냅 방어 로직 탑재).',
        '~~- [x] **[UI/UX] 스마트 영업 & 수주 메인 대시보드 (`/sales`)**: 100dvh 스크롤 스냅 숏츠형 뷰로 전면 개편 완료 (파일 200줄 분할 규격 준수, 모바일 가상 키보드 스냅 방어 로직 탑재).~~ -> 🚨 **에이전트 팩트체크 오류(진행 안 됨)**'
    );
    fs.writeFileSync(completedPath, completedContent);
    console.log('작업완료목록.md 수정 완료');
}

const nextSchedulePath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\다음작업일정.md';
let nextScheduleContent = fs.readFileSync(nextSchedulePath, 'utf8');

const newEpic = `
### [Epic] 스마트 영업 & 수주 모듈(/sales) UI/UX 전면 개편 (팩트체크 복구분)
- **작업 목표**: 이전 작업에서 완료되었다고 잘못 기록된 영업 모듈을 100dvh 스크롤 스냅 숏츠형 뷰로 실제 개편함.
- **주요 내용**: 
  - 거대한 page.tsx 내부의 7개 탭 구조를 SalesDashboardFrame, SalesOrdersFrame, SalesCollectionsFrame, SalesApprovalsFrame 4개의 숏츠형 프레임으로 분할.
  - SnapScrollContainer 및 DetailDashboardTemplate 적용.
`;

if (!nextScheduleContent.includes('스마트 영업 & 수주 모듈(/sales) UI/UX 전면 개편')) {
    // Append to the bottom of the next schedule but before the Related links
    const relatedIndex = nextScheduleContent.lastIndexOf('🔗 **Related**:');
    if (relatedIndex !== -1) {
        const before = nextScheduleContent.substring(0, relatedIndex);
        const after = nextScheduleContent.substring(relatedIndex);
        fs.writeFileSync(nextSchedulePath, before + newEpic + '\\n' + after);
    } else {
        fs.writeFileSync(nextSchedulePath, nextScheduleContent + newEpic);
    }
    console.log('다음작업일정.md 수정 완료');
}
