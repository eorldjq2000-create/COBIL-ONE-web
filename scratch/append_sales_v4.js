const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

// 1. 영업_모듈.md 덧붙이기
const docPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\01_시스템_모듈\\영업_모듈.md';
const docContent = fs.readFileSync(docPath, 'utf8');

const newContent = `
**[2026-07-20] 사이드바 동기화 트랩 방어 및 100dvh 완전체 적용**
1. **사이드바 동기화 트랩 해결**: Next.js App Router에서 \`window.history.replaceState\`를 통한 얕은(Shallow) 라우팅 시 사이드바 메뉴가 주소를 인식하지 못해 활성화 상태가 불일치하는 심각한 정합성 버그를 발견함.
2. **해결책**: \`window.dispatchEvent(new Event('popstate'));\`를 강제 발송하여 Next.js 라우터 엔진에 노크를 해주는 순수 웹 표준 해법을 적용함. 무한 루프 핑퐁을 막기 위해 \`window.location.pathname !== newUrl\` 조건문을 철저히 검증함.
3. **200줄 컴포넌트 캡슐화**: \`page.tsx\`에 600줄 넘게 몰려 있던 폼 로직을 \`OrderForm.tsx\`, \`OrderList.tsx\`로 추출하여 \`SalesOrdersFrame\`에 조립, 클린 아키텍처 규칙을 100% 준수함.
`;

if (!docContent.includes("사이드바 동기화 트랩 방어")) {
  const parsed = matter(docContent);
  const updatedDoc = matter.stringify(parsed.content + "\n" + newContent, parsed.data);
  fs.writeFileSync(docPath, updatedDoc, 'utf8');
  console.log('영업_모듈.md updated successfully.');
} else {
  console.log('영업_모듈.md already contains the update. (Idempotency)');
}

// 2. 작업 상태 동기화 (Task State Sync)
const todoPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\04_작업_스케줄러\\다음작업일정.md';
const donePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\04_작업_스케줄러\\작업완료목록.md';

let todoContent = fs.readFileSync(todoPath, 'utf8');
let doneContent = fs.readFileSync(donePath, 'utf8');

const taskKeyword = "스마트 영업 수주 모듈";
if (todoContent.includes(taskKeyword)) {
  // 간단한 줄바꿈 분리 및 삭제
  const lines = todoContent.split('\\n');
  const remainingLines = lines.filter(line => !line.includes(taskKeyword));
  fs.writeFileSync(todoPath, remainingLines.join('\\n'), 'utf8');
  
  if (!doneContent.includes(taskKeyword)) {
    fs.writeFileSync(donePath, doneContent + "\\n- [x] " + taskKeyword + " 숏츠 뷰 개편 완료 (2026-07-20)", 'utf8');
  }
  console.log('Task moved to completed.');
}
