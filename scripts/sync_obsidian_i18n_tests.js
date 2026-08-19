const fs = require('fs');
const path = require('path');

const dateStr = '2026-08-20';

const targetPaths = [
  'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md',
  'C:\\Users\\cs376\\안티그래비티\\second-brain\\1. Projects\\코빌원\\작업완료목록.md',
];

const appendContent = `

### [${dateStr}] [V4 완결] i18n 4개 국어 번역 완결, CRM/QMS Vitest 테스트 확충 및 /api/health 다중 서비스 관측성 배포
- **핵심 맥락 및 의사결정 배경 (Rationale)**:
  - **i18n 365건 번역 완결**: \`docs/I18N_TRANSLATION_TODO.md\`에 남아있던 한국어 폴백 문자열 365건을 영어(\`en.json\`), 일본어(\`ja.json\`), 중국어(\`zh.json\`) 전용 정밀 ERP 도메인 번역으로 전수 교체하여 다국어 UI 완성.
  - **보안 시크릿 Fail-Fast 원복**: \`VAT_ENCRYPTION_SECRET\`, \`CARRIER_ENCRYPTION_SECRET\`, \`MFA_ENCRYPTION_SECRET\`을 필수(\`.min(32)\`)로 복원하고, 정적 빌드 프리렌더링 단계만 안전하게 분리 우회.
  - **CRM · QMS 단위 테스트 보강**: \`src/app/api/sales/crm/crm.test.ts\`(고객사, 리드, 영업기회 FSM 상태전이 검증) 및 \`src/app/api/qms/qms-holds.test.ts\`(LOT 보류/해제 트랜잭션, 초과 수량 400 방어 검증)를 신설하여 테스트 커버리지 대폭 상향.
  - **다중 서비스 헬스체크 표준화**: \`/api/health\`에 Firestore DB ping, Upstash Redis ping / 인메모리 슬라이딩 윈도우 fallback 관측, Cloudflare R2 스토리지 설정 여부를 통합하고 \`OPERATIONS_RUNBOOK.md\` 런북 최신화.
- **수정 및 추가 파일 목록**:
  - \`src/locales/en.json\`
  - \`src/locales/ja.json\`
  - \`src/locales/zh.json\`
  - \`docs/I18N_TRANSLATION_TODO.md\`
  - \`docs/OPERATIONS_RUNBOOK.md\`
  - \`src/lib/env.ts\`
  - \`src/app/api/health/route.ts\`
  - \`src/app/api/qms/lots/holds/route.ts\`
  - \`src/app/api/sales/crm/crm.test.ts\`
  - \`src/app/api/qms/qms-holds.test.ts\`
- 🔗 **Related**: [[작업완료목록]] | [[MY-DB]] | [[COBIL-admin]]
`;

targetPaths.forEach(filePath => {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    let existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    if (!existing.includes('i18n 4개 국어 번역 완결, CRM/QMS Vitest 테스트 확충')) {
      fs.appendFileSync(filePath, appendContent, 'utf8');
      console.log(`Successfully appended to: ${filePath}`);
    } else {
      console.log(`Already synced: ${filePath}`);
    }
  } catch (err) {
    console.error(`Failed to update ${filePath}:`, err);
  }
});
