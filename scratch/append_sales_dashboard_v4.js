const fs = require('fs');
const matter = require('gray-matter');

const docPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\01_시스템_모듈\\영업_모듈.md';

if (fs.existsSync(docPath)) {
  const docContent = fs.readFileSync(docPath, 'utf8');

  const newContent = `
**[2026-07-20] 대시보드 리뉴얼 및 시스템 가드레일(Middleware) 충돌 방어**
1. **CSS Snap과 JS Smooth Scroll의 Jitter 충돌 방어**:
   - **문제점**: 부모 컨테이너가 \`scroll-snap-type: y mandatory\`일 때, 자바스크립트로 \`scrollIntoView({ behavior: 'smooth' })\`를 실행하면 iOS Safari 등에서 네이티브 스냅 물리 엔진과 애니메이션이 충돌하여 화면이 심하게 떨리는 현상(Jitter)이 발생할 수 있음.
   - **해결책**: 가장 안정적인 B2B 성능을 위해 덜덜 떨림을 유발하는 부드러운 스크롤을 포기하고, 즉시 점프하는 \`behavior: 'auto'\`로 우회 적용하여 매끄럽고 안정적인 스크롤 전환을 보장함.
2. **200줄 컴포넌트 캡슐화 규칙 통과 (미들웨어 방어)**:
   - **문제점**: 듀얼 Y축 라인 차트(recharts)와 실데이터 기반 AI 인사이트 로직을 메인 프레임에 모두 넣으려다 200줄 제한 미들웨어에 걸려 시스템 반려(Reject) 처리를 당함.
   - **해결책**: 차트는 \`SalesRevenueChart.tsx\`, AI 로직은 \`SalesCopilotSection.tsx\`로 극 세분화(Chunking)하여 서브 모듈화하고, 부모에서는 단순 조립만 하도록 아키텍처를 강제 분할함.
3. **프레임 드랍 방어 (useMemo 렌더링 최적화)**:
   - **문제점**: \`salesOrders\`와 \`clientReceivables\`를 순회하며 분석하는 Rule-based 코파일럿 알고리즘이 순수 렌더 루틴에 노출될 경우, 스크롤 틱마다 무거운 배열 연산이 재실행되어 프레임 드랍 유발.
   - **해결책**: 분석 알고리즘 전체를 \`useMemo\`로 감싸 데이터(deps)가 변경될 때만 연산이 돌도록 철저히 메모이제이션(Memoization)하여 대시보드 렌더링 성능을 극대화함.
`;

  if (!docContent.includes("대시보드 리뉴얼 및 시스템 가드레일")) {
    const parsed = matter(docContent);
    const updatedDoc = matter.stringify(parsed.content + "\n" + newContent, parsed.data);
    fs.writeFileSync(docPath, updatedDoc, 'utf8');
    console.log('영업_모듈.md updated successfully.');
  } else {
    console.log('영업_모듈.md already contains the update. (Idempotency)');
  }
}

// 2. 작업 상태 동기화 (Task State Sync)
const todoPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\다음작업일정.md';
const donePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md';

if (fs.existsSync(todoPath)) {
  let todoContent = fs.readFileSync(todoPath, 'utf8');
  let doneContent = fs.existsSync(donePath) ? fs.readFileSync(donePath, 'utf8') : '';

  const taskKeyword = "스마트 영업 수주 모듈";
  if (todoContent.includes(taskKeyword)) {
    const lines = todoContent.split('\\n');
    const remainingLines = lines.filter(line => !line.includes(taskKeyword));
    fs.writeFileSync(todoPath, remainingLines.join('\\n'), 'utf8');
    
    if (!doneContent.includes(taskKeyword)) {
      fs.writeFileSync(donePath, doneContent + "\\n- [x] 스마트 영업 수주 모듈 대시보드 리뉴얼 및 200줄 최적화 완료 (2026-07-20)", 'utf8');
    }
    console.log('Task state synced.');
  } else {
    console.log('Task keyword not found in todo. Adding to done anyway.');
    if (!doneContent.includes("스마트 영업 수주 모듈 대시보드 리뉴얼")) {
      fs.writeFileSync(donePath, doneContent + "\\n- [x] 스마트 영업 수주 모듈 대시보드 리뉴얼 및 200줄 최적화 완료 (2026-07-20)", 'utf8');
      console.log('Task state synced (added to done).');
    }
  }
}
