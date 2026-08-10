const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];

const targetPaths = [
  'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md',
];

const appendContent = `

### [${dateStr}] [V4 완결] AI 코인 사용내역 추적·딥링크 & 재무 수동 폴백 R2 실스토리지·파싱 연동 완수
- **핵심 맥락 및 의사결정 배경 (Rationale)**:
  - 전표 연장권 대량 구매 특성(\`JOURNAL_EXTENSION\`)에 맞춰 \`journal/extend/route.ts\` 트랜잭션 내 \`CoinTransactions\` 사용 로그 기록 및 회사 문서 \`journal_extension_credits\` 잔여 수량 증가 반영.
  - 영수증 OCR 저장(\`journal/ocr-submit/route.ts\`) 시 누락되었던 \`CoinTransactions\` 로그를 신설하고 생성된 전표 ID를 \`refId\`, \`refType: 'JOURNAL_ENTRY'\`로 1:1 결합.
  - \`AiCoinHistorySection.tsx\`에서 \`refId\`/\`refType\` 존재 시 클릭 가능한 딥링크(\`/finance/journal-entries?highlight={refId}\`) 조건부 렌더링 추가.
  - \`finance/fallback/route.ts\`에서 업로드 파일 원본 바이트를 R2 Object Lock 5년 보존 경로(\`{cc}/finance-fallback/{channel}/{yyyy}/{mm}/{hash}_{fileName}\`)로 실제 업로드.
  - 파싱된 엑셀 데이터를 \`BankTransactions\` / \`Expenses\` / \`TaxInvoices\` 서브컬렉션에 실데이터로 기록하고 은행 페이지 실시간 구독 연동.
- **수정 파일 목록**:
  - \`src/app/api/finance/journal/extend/route.ts\`
  - \`src/app/api/finance/journal/ocr-submit/route.ts\`
  - \`src/components/settings/AiCoinHistorySection.tsx\`
  - \`src/app/api/finance/fallback/route.ts\`
  - \`src/app/[lang]/finance/bank/page.tsx\`
- 🔗 **Related**: [[작업완료목록]] | [[MY-DB]]
`;

targetPaths.forEach(filePath => {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    let existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    if (!existing.includes('[V4 완결] 재무/창고 모듈 고아·중복 정리')) {
      fs.appendFileSync(filePath, appendContent, 'utf8');
      console.log(`Successfully appended to: ${filePath}`);
    } else {
      console.log(`Already synced: ${filePath}`);
    }
  } catch (err) {
    console.error(`Failed to update ${filePath}:`, err);
  }
});
