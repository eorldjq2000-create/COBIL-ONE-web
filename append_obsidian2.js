const fs = require('fs');

const text = `
## 10. OCR (일반전표) Upstage 최신 API 2단계 아키텍처 마이그레이션
- **에러 상황**: 프론트엔드에서 영수증 스캔 시 \`SSL alert number 40 (EPROTO)\` 에러 발생
- **원인**: Upstage의 구형 \`v1/document-ai/ocr\` 엔드포인트가 만료(Deprecated)되면서 서버에서 연결 강제 차단
- **의사결정**: 세금계산서와 동일하게 \`document-digitization\` 엔드포인트로 Raw 텍스트 추출 후, \`solar-pro\` LLM으로 JSON 구조화하는 2-Step 아키텍처 도입
- **결과**: \`api/finance/journal/ocr/route.ts\`에 해당 방식 적용 완료. (명함 OCR은 이미 적용되어 있었음)
`;

fs.appendFileSync('C:\\Users\\황령산PC-04\\안티그래비티 폴더\\second-brain\\MY-DB-Diary.md', text);
console.log('Appended to Diary successfully!');
