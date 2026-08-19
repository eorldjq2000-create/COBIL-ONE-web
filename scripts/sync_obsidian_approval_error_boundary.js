const fs = require('fs');
const path = require('path');

const today = new Date();
const year = today.getFullYear();
const month = String(today.getMonth() + 1).padStart(2, '0');
const day = String(today.getDate()).padStart(2, '0');
const dateStr = `${year}-${month}-${day}`;

const brainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

// 1. 작업완료목록.md Append
const targetPaths = [
  path.join(brainPath, 'Works', 'COBIL', '코빌원', '03_로드맵_및_일정', '작업완료목록.md'),
  path.join(brainPath, 'Works', 'COBIL', '코빌원', '작업완료목록.md'),
  path.join(brainPath, '1. Projects', '코빌원', '작업완료목록.md'),
];

const appendContent = `
### [${dateStr}] [결재 & 안정성] 전자결재 서명 체인 마감 및 전역 에러 바운더리 구축
- **배경 및 Rationale**:
  1. \`DigitalSignaturePad\` 캔버스 서명 수집이 프론트/백엔드 서비스에 구축되어 있었으나, API 게이트웨이(\`approve/route.ts\`)에서 \`signatureDataUrl\` 파라미터 전달 누락으로 결재 도장(\`stamp_url\`) 저장이 유실되던 결함을 외과적으로 해결.
  2. Next.js 런타임 예외 발생 시 전체 화이트아웃 크래시를 방지하기 위해 다국어 에러 바운더리(\`[lang]/error.tsx\`) 및 루트 복구 화면(\`global-error.tsx\`) 신설.
- **수정/신설 파일**:
  - \`MY-DB/src/app/api/approval/approve/route.ts\`: \`signatureDataUrl\` 바디 추출 및 \`processRequest\` 전달.
  - \`MY-DB/src/app/api/approval/approve/route.test.ts\`: 서명 파라미터 전달 단위 테스트 추가.
  - \`MY-DB/src/app/[lang]/error.tsx\`: 다국어(i18n) 재시도 및 대시보드 복구 화면.
  - \`MY-DB/src/app/global-error.tsx\`: 루트 레이아웃 크래시 대비 전역 복구 화면.
- **검증**: \`typecheck\` 0 errors, \`vitest\` 69개 파일 283개 테스트 100% 통과, \`npm run build\` 성공.
- 🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;

targetPaths.forEach(filePath => {
  try {
    const dir = path.dirname(filePath);
    if (fs.existsSync(dir)) {
      let existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
      if (!existing.includes('[결재 & 안정성] 전자결재 서명 체인 마감')) {
        fs.appendFileSync(filePath, appendContent, 'utf8');
        console.log(`Successfully appended to: ${filePath}`);
      } else {
        console.log(`Already synced: ${filePath}`);
      }
    }
  } catch (err) {
    console.error(`Failed to update ${filePath}:`, err.message);
  }
});

// 2. 다음작업일정.md 최신화 (완료된 P0/P1 체크 표시)
const todoPath = path.join(brainPath, 'Works', 'COBIL', '코빌원', '03_로드맵_및_일정', '다음작업일정.md');
try {
  if (fs.existsSync(todoPath)) {
    let todoContent = fs.readFileSync(todoPath, 'utf8');
    todoContent = todoContent.replace('- [ ] **[DEFECT-SEC-01]**', '- [x] **[DEFECT-SEC-01]**');
    todoContent = todoContent.replace('- [ ] **[DEFECT-SEC-02]**', '- [x] **[DEFECT-SEC-02]**');
    todoContent = todoContent.replace('- [ ] **[DEFECT-TEN-01]**', '- [x] **[DEFECT-TEN-01]**');
    todoContent = todoContent.replace('- [ ] **[DEFECT-TEN-02]**', '- [x] **[DEFECT-TEN-02]**');
    todoContent = todoContent.replace('- [ ] **[DEFECT-DATA-01]**', '- [x] **[DEFECT-DATA-01]**');
    todoContent = todoContent.replace('- [ ] **[DEFECT-DATA-02]**', '- [x] **[DEFECT-DATA-02]**');
    todoContent = todoContent.replace('- [ ] **[DEFECT-STAB-01]**', '- [x] **[DEFECT-STAB-01]**');
    todoContent = todoContent.replace('- [ ] **[DEFECT-AUD-01]**', '- [x] **[DEFECT-AUD-01]**');
    fs.writeFileSync(todoPath, todoContent, 'utf8');
    console.log(`Successfully updated todo list in: ${todoPath}`);
  }
} catch (err) {
  console.error(`Failed to update todo list:`, err.message);
}

// 3. Diary 저장
const diaryDir = path.join(brainPath, 'Diary', '코빌원', String(year), month, day);
try {
  if (!fs.existsSync(diaryDir)) {
    fs.mkdirSync(diaryDir, { recursive: true });
  }
  const diaryFile = path.join(diaryDir, '대화내역_코빌원_전자결재서명_및_에러바운더리_마감.md');
  const diaryContent = `---
title: 대화내역 코빌원 전자결재 서명 체인 마감 및 전역 에러 바운더리 구축
date: ${today.toISOString()}
category: conversation
project: COBIL-ONE
tags:
  - role/backend-api
  - role/frontend
  - approval
  - error-boundary
---

## 🔍 [${dateStr}] 전자결재 서명 체인 마감 및 전역 에러 바운더리 구축 완수

### 1. 배경 및 실측 검증
- 과거 기술 감사 문서 스냅샷과 실제 활성 코드베이스 간 괴리 해소.
- P0 결함 4건 및 복합 인덱스, 재고 실사 트랜잭션 등은 이미 완료되어 있음을 실측 확인.
- 실제 누락 지점이었던 \`approve/route.ts\`의 \`signatureDataUrl\` 파라미터 전달 2줄을 외과적으로 수정하여 서명 체인 완결.
- \`MY-DB\`의 화이트아웃 방지를 위한 \`error.tsx\` 및 \`global-error.tsx\` 신설.

### 2. 검증 결과
- \`typecheck\` 0 errors
- \`vitest\` 69개 테스트 파일 283개 테스트 100% 통과
- Next.js 프로덕션 빌드 성공
`;
  fs.writeFileSync(diaryFile, diaryContent, 'utf8');
  console.log(`Successfully written diary to: ${diaryFile}`);
} catch (err) {
  console.error('Failed to create diary:', err.message);
}
