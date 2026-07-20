const fs = require('fs');
const filePath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\제2의뇌\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
let content = fs.readFileSync(filePath, 'utf8');

const newLog = `\n\n### 2026-07-20: 핫픽스 3 (자재 수량/단위 인라인 수정 및 재고조정 로그 연동)\n- **문제 배경 및 의사결정**: 자재 목록에서 수량을 더블클릭하여 수정할 때, 단위('개', 'BOX' 등)도 드롭다운으로 함께 수정하도록 UI 개선을 요청받았습니다. 또한 인라인으로 수량을 직접 변경(재고조정)했을 때 재고 변동 내역에 로그가 누락되는 문제점이 발견되었습니다.\n- **해결 및 의사결정**:\n  1. **UI 통합**: ItemTable.tsx에서 수량 더블클릭 시 숫자 입력칸과 단위 드롭다운이 함께 표시되도록 UI를 개편했습니다.\n  2. **트랜잭션 연동**: useItemTable.ts에 handleSaveQuantityAndUnit 함수를 신설하여, 수량 변경 시 기존 수량과 비교해 차이가 나면 Inventory_Transactions에 '관리자 직접 재고수정' 메모와 함께 IN/OUT 로그를 자동 기록하도록 처리했습니다.\n  3. **단위 규격화**: 모든 단위 선택 UI를 ['개', 'BOX', 'kg', 'g', 'L', 'ml', 'm', 'cm', 'set'] 배열로 통일했습니다.\n\n🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[창고_모듈]]\n`;

if (!content.includes('핫픽스 3 (자재 수량/단위 인라인 수정 및 재고조정 로그 연동)')) {
  // We need to place this before the final Related link if possible, or just at the end.
  // The file has a final related link at the end. It's better to just append it.
  fs.writeFileSync(filePath, content + newLog);
  console.log('Appended successfully');
} else {
  console.log('Already exists');
}
