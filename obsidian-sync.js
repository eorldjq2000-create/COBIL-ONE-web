const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const targetPath = "c:/Users/cs376/안티그래비티/second-brain/Diary/2026/07/29/2026-07-29_[MY-DB]_긴급점검_404오류해결_및_API보완.md";

fs.mkdirSync(path.dirname(targetPath), { recursive: true });

const newContent = `
## 🚀 작업 요약: 긴급점검 404 루프 해결 및 회계/API 모듈 픽스
- **수행일시**: ${new Date().toISOString()}
- **발생했던 문제점**:
  1. 다국어(i18n) 시스템 도입 이후, \`src/app/page.tsx\` 및 \`/login\` 폴더가 \`[lang]\` 폴더 밖(root)에 남아있었음.
  2. 관리자 긴급점검 모드 작동 시, 미인증 유저를 \`/login\`으로 리다이렉트하는 \`AuthContext\`와, 모든 경로를 \`/ko/login\`으로 강제 변환하는 \`useLocalizedRouter\`가 충돌하여 무한 404 에러(루프) 발생.
  3. 회계 모듈(\`useJournalEntries.ts\`)에서 프론트엔드가 \`updateDoc\`으로 DB 트랜잭션을 직접 처리하여 무결성 위험 존재.
  4. 일부 API 라우트(\`branches/route.ts\`)에서 불필요한 이중 \`.where()\` 복합 인덱스 조회로 인해 500 크래시 잠재 위험 존재.
- **의사결정 이유 및 해결 방안**:
  1. **라우팅 이관**: 누락된 최상단 페이지(login, register, auth 등)를 모두 \`src/app/[lang]/\` 안으로 이관(Move)하여 \`/ko/login\` 경로가 정상 동작하도록 수정.
  2. **AuthContext 패치**: \`pathname !== '/login'\` 로직을 \`!pathname.endsWith('/login')\`으로 변경하여 다국어 경로(\`/ko/login\`)와 호환되게 패치.
  3. **API-First 규칙 적용**: 회계 전표 수정 및 상태 변경을 서버리스 백엔드로 격리하기 위해 \`/api/finance/journal/status\`, \`/api/finance/journal/update\` API를 신설하고 fetch 로직으로 대체.
  4. **인덱스 최적화**: 복합 쿼리를 단일 \`.where()\` + In-memory 필터링 방식으로 변경하여 인덱스 에러 원천 차단.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;

let finalOutput = '';

if (fs.existsSync(targetPath)) {
  const fileContent = fs.readFileSync(targetPath, 'utf8');
  if (!fileContent.includes('긴급점검 404 루프 해결')) {
    const parsed = matter(fileContent);
    finalOutput = matter.stringify(parsed.content + "\n" + newContent, parsed.data);
  } else {
    console.log("Already appended (Idempotency check passed).");
    process.exit(0);
  }
} else {
  const frontmatter = {
    title: "[MY-DB] 긴급점검 404 에러 픽스 및 API 보완",
    date: new Date().toISOString().split('T')[0],
    category: "Development",
    project: "COBIL-ONE",
    tags: ["role/backend-api", "role/frontend", "troubleshooting", "i18n", "routing"]
  };
  finalOutput = matter.stringify(newContent, frontmatter);
}

fs.writeFileSync(targetPath, finalOutput, 'utf8');
console.log("V4 Obsidian append complete:", targetPath);
