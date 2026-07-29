const fs = require('fs');
const matter = require('gray-matter');

const salesModulePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\01_시스템_모듈\\영업_모듈.md';
const todoPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\다음작업일정.md';
const donePath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md';

const logContent = "\n### [2026-07-20] 영업 모듈 스크롤 및 목록 가림 버그 픽스 (V4 룰 적용)\n" +
"- **증상 (문제점)**: 영업 모듈(SalesOrdersFrame 등)에서 200px Spacer 추가 후 `flex-col`과 `h-full`의 간섭으로 인해 내부 콘텐츠 영역이 찌그러지고 주문 목록이 상단 헤더를 가리는 UI 버그 발생. 또한 Spacer 여유 공간이 스크롤 없이 기본 공간을 차지해버리는 문제.\n" +
"- **의사결정 및 원인 파악**: `h-full` flex 컨테이너 내부에 `shrink-0`인 200px Spacer를 넣으면 flex-1 콘텐츠가 압박을 받음. 기존 창고(Warehouse) 모듈에서는 외부 래퍼를 `relative h-full`로 두고 내부에서 `absolute inset-0 overflow-y-auto`를 써서 해결했음. 영업 모듈에서도 이와 동일하게 Spacer가 내부 레이아웃을 찌그러뜨리지 않도록 구조를 변경해야 함.\n" +
"- **수정 사항 (Surgical Bypass)**:\n" +
"  - 외부 컨테이너는 순수 `w-full h-full overflow-y-auto block` 구조로 변경 (flex-col 제거).\n" +
"  - 내부 콘텐츠는 `flex flex-col min-h-full` 래퍼로 묶어서 콘텐츠가 브라우저 높이(100vh)를 온전히 차지하게 보장.\n" +
"  - Spacer `div`는 이 내부 `min-h-full` 래퍼의 바깥쪽(아래)에 배치하여, 화면을 내릴 때 비로소 200px의 바닥 공간이 확보되도록 아키텍처 재조정 완료.\n" +
"  - `SalesOrdersFrame`, `SalesDashboardFrame`, `SalesApprovalsFrame`, `SalesCollectionsFrame` 총 4개의 모듈 프레임 모두 동일한 구조로 교차 검증 및 적용 완료.\n\n" +
"🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[영업_모듈]]\n";

function appendToDoc(targetPath, text) {
    if (!fs.existsSync(targetPath)) return;
    const raw = fs.readFileSync(targetPath, 'utf8');
    const parsed = matter(raw);
    
    // Idempotency check
    if (parsed.content.includes('영업 모듈 스크롤 및 목록 가림 버그 픽스')) {
        console.log('[Skip] Already appended in ' + targetPath);
        return;
    }
    
    // Date tracking
    if (!parsed.data.date) {
        const stats = fs.statSync(targetPath);
        parsed.data.date = stats.birthtime.toISOString();
    }
    
    parsed.content = parsed.content.trim() + '\n\n' + text.trim() + '\n';
    
    const newContent = matter.stringify(parsed.content, parsed.data);
    fs.writeFileSync(targetPath, newContent, 'utf8');
    console.log('[Success] Appended to ' + targetPath);
}

// 1. Update Knowledge Doc
appendToDoc(salesModulePath, logContent);

// 2. Update Done List
appendToDoc(donePath, logContent);

// 3. Remove from Todo List (Sync State)
if (fs.existsSync(todoPath)) {
    let todoContent = fs.readFileSync(todoPath, 'utf8');
    if (todoContent.includes('목록이 이름을가림')) {
        const lines = todoContent.split('\n');
        const newLines = lines.filter(line => !line.includes('목록이 이름을가림') && !line.includes('스크롤'));
        fs.writeFileSync(todoPath, newLines.join('\n'), 'utf8');
        console.log('[Success] Cut from Todo list');
    }
}
