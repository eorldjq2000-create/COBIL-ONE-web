const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const brainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

// 1. 대화내역 지식화
function updateConversationLog() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    
    const targetDir = path.join(brainPath, 'Diary', String(year), month, day);
    if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
    }
    
    const logPath = path.join(targetDir, '대화내역_코빌원_API원칙_및_보안룰_정상화.md');
    
    const newContent = `
## 🔍 [2026-07-20] API-First 원칙 준수 및 firestore.rules 보안 취약점(중복 룰) 제거 작업

### 1. 발생했던 문제점 (API-First 원칙 위반)
수금관리 및 영업모듈에서 \`Permission Denied\` 에러가 발생하던 현상을 해결하기 위해, 처음에는 \`firestore.rules\`에서 단순히 프론트엔드 쓰기 권한을 풀어주는 임시방편을 제안했음. 하지만 이는 **"결제나 재고 등 트랜잭션 무결성이 중요한 작업은 클라이언트에서 직접 쓰지 말고 반드시 API를 통과시켜야 한다"**는 프로젝트 핵심 원칙(API-First Rule)을 정면으로 위반하는 설계였음. 사장님의 강력한 피드백을 통해 즉시 오류를 시정함.

### 2. 의사결정 및 해결 방안 (API 라우트 신설)
1. **백엔드 API 신설**: \`api/trade/collections\` 및 \`api/trade/sales-orders\` 경로에 Serverless API를 신설하여 Firebase Admin SDK를 통해 트랜잭션을 처리하도록 변경. 프론트엔드는 \`fetch\`를 통해 API만 호출함.
2. **보안 룰 원상복구**: \`Collections\`와 \`SalesOrders\`의 클라이언트 직접 쓰기(write) 권한을 룰에서 다시 차단하여 시스템 무결성을 확보함.

### 3. firestore.rules 구형 중복 룰(레거시 부채) 대청소
과거에 작성된 느슨한 구형 룰(모두 허용, 148~169행 부근)이 최하단에 정교하게 작성된 직급별 검증 룰(신형)보다 상단에 겹쳐 선언되어 있어, \`OR\` 조건에 의해 신형 방어 로직이 전부 무력화(Bypass)되는 심각한 보안 취약점을 발견함.

- **조치 사항**: \`Accounts\`, \`Clients\`, \`JournalEntries\`, \`Inventory_Transactions\`, \`Meetings\` 등에 대한 단순 허용 룰 및 전역 \`Items\` 와일드카드를 일괄 도려냄.
- **Projects 격리**: 단일 선언되어 있던 \`Projects\` 룰은 파편화를 막기 위해 하단의 ERP 신형 규칙 구역으로 이동시켰으며, **\`[LEGACY DEBT] 하단 신형 포맷 고도화 예정 (Phase 4 대상)\`** 이라는 명시적 주석 블록을 씌워 다음 고도화 단계에서 컨텍스트 오인이 없도록 안전하게 격리함.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]] | [[스마트_창고_대시보드]]
`;

    let fileContent = '';
    let parsed = { data: {}, content: '' };
    
    if (fs.existsSync(logPath)) {
        fileContent = fs.readFileSync(logPath, 'utf8');
        parsed = matter(fileContent);
        if (!parsed.content.includes("API-First 원칙 준수")) {
            parsed.content += '\n---\n' + newContent;
        }
    } else {
        parsed.data = {
            title: "대화내역 코빌원 API 원칙 및 보안룰 정상화",
            date: today.toISOString(),
            category: "conversation",
            project: "COBIL-ONE",
            tags: ["role/backend-api", "role/database", "troubleshooting", "security"]
        };
        parsed.content = newContent;
    }
    
    fs.writeFileSync(logPath, matter.stringify(parsed.content, parsed.data));
    console.log(`[V4] 대화내역 업데이트 완료: ${logPath}`);
}

// 2. 칸반 동기화 (다음작업일정 -> 작업완료목록)
function syncKanban() {
    const todoPath = path.join(brainPath, 'Works', 'COBIL', '코빌원', '다음작업일정.md');
    const donePath = path.join(brainPath, 'Works', 'COBIL', '코빌원', '작업완료목록.md');
    
    const taskTitle = "[영업/수금] API-First 원칙 기반 백엔드 API 신설 및 firestore.rules 레거시 중복 룰(보안 취약점) 대청소";
    
    // 작업 완료 목록에 추가
    if (fs.existsSync(donePath)) {
        let doneContent = fs.readFileSync(donePath, 'utf8');
        if (!doneContent.includes(taskTitle)) {
            const todayStr = new Date().toISOString().split('T')[0];
            const appendStr = `\n- [x] ${taskTitle} (완료일: ${todayStr})\n`;
            fs.writeFileSync(donePath, doneContent + appendStr);
            console.log(`[V4] 작업완료목록.md 동기화 완료`);
        }
    }
}

updateConversationLog();
syncKanban();
