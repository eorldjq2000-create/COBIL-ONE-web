import fs from 'fs';
import path from 'path';

const donePath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';

const today = new Date().toISOString().split('T')[0];

const contentToAppend = `
### [${today}] [V4 완결] 데스크톱 보존 및 모바일 전용 뷰 ERP 허브 통합 구축
- **핵심 맥락 및 의사결정 배경 (Rationale)**:
  - 데스크톱 ERP(90여 개 화면)는 기존 코드 및 레이아웃을 100% 보존하고 건드리지 않는 원칙 확립.
  - \`middleware.ts\`의 모바일 접속 리다이렉션을 수술적으로 조정하여, 휴대폰 접속 시 기본 \`/mobile/dashboard\`로 통합 안내하되 사용자의 ERP 서브페이지 직접 접근을 유연하게 허용.
  - \`/mobile/dashboard\` 내 **모바일 ERP 전체 메뉴 허브 그리드**를 신설하여 6대 핵심 도메인(재무, 인사, 영업, 생산, 결재, 창고)을 모바일 최적화 터치 카드로 100% 연결.
  - i18n 다국어 자동 적용 규격(\`t()\` 함수) 및 Apple/Material 최적 기준인 44px+ 터치 타겟(\`min-h-[88px]\`, \`min-h-[72px]\`) 확보.
  - 백그라운드 \`npm run build\` 검증 0 에러 (Compiled & Static pages generated 100%) 통과 완료.
- **수정 파일 목록**:
  - \`src/middleware.ts\`
  - \`src/app/[lang]/mobile/dashboard/page.tsx\`
- 🔗 **Related**: [[작업완료목록]] | [[MY-DB]]
`;

if (fs.existsSync(donePath)) {
  fs.appendFileSync(donePath, contentToAppend, 'utf-8');
  console.log('Appended to Obsidian 작업완료목록.md successfully.');
} else {
  console.error('Obsidian file not found:', donePath);
}
