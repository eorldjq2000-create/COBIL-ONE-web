const fs = require('fs');
const file = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';

const dateStr = new Date().toISOString().split('T')[0];

const content = `### [${dateStr}] 구독 및 결제 관리 UI 통폐합 완료
- **작업일**: ${dateStr}
- **주요 내용**:
  1. 기존 어드민 고객사 관리 테이블 상단에 '만료 임박 (3일 내)', '만료됨' 필터 토글 도입
  2. 고객사 상태에 따라 만료일 배지를 직관적으로 표시 (정상 이용 중, 만료 임박, 만료됨)
  3. /subscriptions 페이지를 삭제하고, 해당 결제 내역과 기한 연장/정기결제 해지 제어 버튼을 고객사 관리 확장 행 내부로 완벽히 흡수 통합.
- **대화 맥락**: 사장님께서 기존 결제 관리 페이지의 결제 내역 뜨는 방식과 모든 기능을 고객사 관리에 통합시켜 구독성을 높이는 방향으로 플랜을 승인하셨고, 이에 따라 관련 기능을 병합하여 하나의 화면에서 일괄 처리가 가능하도록 구현했습니다.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]
`;

let existing = '';
if(fs.existsSync(file)) {
  existing = fs.readFileSync(file, 'utf8');
}
if(!existing.includes('구독 및 결제 관리 UI 통폐합 완료')) {
  fs.appendFileSync(file, '\n\n' + content);
  console.log('Appended to completed tasks doc.');
} else {
  console.log('Already exists in completed tasks doc.');
}
