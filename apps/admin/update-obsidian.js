const fs = require('fs');
const path = require('path');
const file = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\COBIL-admin\\\\대화기록_보관소\\\\대화기록_구독결제관리_UI_통폐합.md';

const content = `# 💳 구독 및 결제 관리 UI 통폐합 완료

**배경 및 문제점**:
기존에는 어드민의 [고객사 관리] 페이지와 [구독 및 결제 관리] 페이지가 분리되어 있어, 결제 내역 조회 및 구독 만료 확인 등의 작업에서 페이지 간 이동이 잦고 직관적이지 않았습니다.

**의사결정 및 구현**:
1. **필터 토글 도입**: 단순 검색을 넘어 '만료 임박 (3일 내)', '만료됨' 필터 토글을 도입하여 구독 갱신이 필요한 기업을 직관적으로 필터링하도록 함.
2. **복합 컬럼 구성**: 테이블의 기존 생성일 컬럼을 '상태 및 만료일'로 개편하고, 🟢 정상 이용 중, 🟠 만료 임박, 🔴 만료됨/해지됨 배지를 추가하여 직관성 확보.
3. **UI 통폐합 및 확장 행 활용**: \`/subscriptions\` 페이지를 완전히 삭제하고, 해당 페이지의 \`PaymentHistory\` 내역과 기한 연장, 정기결제 해지 제어 버튼을 \`CompaniesTable\`의 확장(Expanded) 뷰 내부로 흡수 통합.

이를 통해 어드민 작업자는 하나의 고객사 화면 안에서 결제 연장부터 히스토리 추적, AI 토큰 지급까지 일괄 처리가 가능해졌습니다.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]`;

let existing = '';
if(fs.existsSync(file)) {
  existing = fs.readFileSync(file, 'utf8');
}
if(!existing.includes('구독 및 결제 관리 UI 통폐합 완료')) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, '\n\n' + content);
  console.log('Appended to Obsidian doc.');
} else {
  console.log('Already exists in Obsidian doc.');
}
