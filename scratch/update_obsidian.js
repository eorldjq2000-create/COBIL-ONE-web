const fs = require('fs');
const path = require('path');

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

// 1. Update 작업완료목록.md
const donePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md';
const nextPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\다음작업일정.md';

let nextContent = fs.existsSync(nextPath) ? fs.readFileSync(nextPath, 'utf8') : '';
// Remove related lines (naive implementation for kanban cut)
nextContent = nextContent.replace(/- \[ \] 레시피,대기지시 드롭다운 내역 뜨게 하기.*/g, '');
nextContent = nextContent.replace(/- \[ \] 최근생산지시 갯수 및 차트 연동.*/g, '');
nextContent = nextContent.replace(/- \[ \] 납품거래처 선택 안 됨 오류 수정.*/g, '');
fs.writeFileSync(nextPath, nextContent, 'utf8');

const doneUpdate = `
### 2026-07-20: 핫픽스 2 (생산 대시보드 상태값 불일치 및 자재 거래처 누락 해결)
- **생산 대시보드 렌더링 수정**: DB 스키마('IN_PROGRESS', 'COMPLETED', 'PLANNED')와 프론트엔드의 문자열 매칭('in_progress' 등) 불일치로 인해 갯수가 0으로 나오고 차트가 렌더링되지 않던 버그 해결.
- **창고 자재 직접 등록 버그 해결**: 'Clients' 컬렉션 조회 시 \`doc.data().name\` 대신 올바른 필드명인 \`doc.data().client_name\`을 매핑하도록 \`ItemTable.tsx\` 로직 픽스 완료. (납품 거래처 정상 노출됨)
- 대화 요약: 상태값 필드명 불일치가 원인이었음을 파악하고 즉시 수정 완료함. 옵시디언 지식문서 업데이트 로직도 동시에 묶어서 수행함.
`;
appendWithIdempotency(donePath, doneUpdate);

// 2. Update 생산_모듈.md & 창고_모듈.md
const prodPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\01_시스템_모듈\\생산_모듈.md';
const warehousePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\01_시스템_모듈\\창고_모듈.md';

const prodUpdate = `
### [Update: 2026-07-20] 생산 대시보드 상태값 및 차트 연동 버그 픽스
- **배경**: 최근 생산 지시 갯수 오류 및 파이 차트 미노출 현상 발생.
- **원인 및 해결**: DB상에서는 상태값이 대문자 상수형(\`IN_PROGRESS\`, \`COMPLETED\`, \`PLANNED\`)으로 저장되는데, 프론트 단에서 소문자(\`in_progress\`)로 필터링하여 데이터 매칭이 0이 되는 문제 파악 후 즉시 픽스.
`;
appendWithIdempotency(prodPath, prodUpdate);

const warehouseUpdate = `
### [Update: 2026-07-20] 자재 직접등록 시 납품 거래처 빈값 오류 픽스
- **배경**: 창고에서 새 자재를 등록할 때 '주요 납품 거래처' 드롭다운이 안 뜨고 선택이 안 됨.
- **원인 및 해결**: \`ItemTable.tsx\` 내에서 Client 목록을 Fetch 할 때, \`name\` 필드가 아닌 \`client_name\` 필드로 저장된 DB 스키마 구조를 맞추지 못해 undefined가 반환되던 문제를 식별하여 매핑 수정 완료.
`;
appendWithIdempotency(warehousePath, warehouseUpdate);

console.log("Obsidian updated successfully.");
