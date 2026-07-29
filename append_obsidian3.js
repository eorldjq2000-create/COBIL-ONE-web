const fs = require('fs');

const text = `
## 11. 일반전표 OCR 엄격성 완화 및 Human-in-the-loop 적용
- **문제점**: OCR 과정에서 \`total_amount\` 등 핵심 데이터 누락 시 400 Bad Request로 전체를 튕겨내어 실무 활용도가 떨어짐.
- **의사결정**: 데이터가 훼손되었어도 무조건 PENDING 상태로 DB에 저장하고, AI가 읽어들인 \`ocr_raw_text\`를 통째로 저장하여 프론트엔드 아코디언에서 검수할 수 있도록 완화. (Human-in-the-loop 방식 도입)
- **결과**: \`api/finance/journal/ocr/route.ts\` 엄격한 검증 로직 폐기 및 \`ocr_raw_text\` 추출 기능 추가 완료. 프론트엔드 \`JournalEntriesTable.tsx\`에 원문 Text 출력 패널 및 [이미지 보기] 모달 호출 버튼 연동 완료.
`;

const targetPath = 'C:\\\\Users\\\\황령산PC-04\\\\안티그래비티 폴더\\\\second-brain\\\\02. 진행중\\\\MY-DB.md';
try {
  fs.appendFileSync(targetPath, text, 'utf8');
  console.log('Appended to Obsidian doc successfully!');
} catch (e) {
  console.error('Failed to append:', e);
}
