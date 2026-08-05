const fs = require('fs');
const canvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';
const canvasData = JSON.parse(fs.readFileSync(canvasPath, 'utf8'));

const node7Index = canvasData.nodes.findIndex(n => n.id === 'b9e296b688637edf');
if (node7Index !== -1) {
  canvasData.nodes[node7Index].text = `# 🗺️ COBIL-ONE 전사 96개 모듈 마스터 데이터 계보 (Data Lineage Flow)

\`\`\`mermaid
%%{init: {'theme': 'dark', 'themeVariables': { 'edgeLabelBackground': '#1e293b', 'edgeLabelColor': '#ffffff', 'edgeColor': '#cbd5e1' }}}%%

graph LR
    %% 스타일 클래스 정의 (첨부 이미지 색상 및 다단계 레이아웃)
    classDef raw fill:#334155,stroke:#64748b,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef staging fill:#dc2626,stroke:#f87171,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef processed fill:#ea580c,stroke:#fb923c,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef curated fill:#ca8a04,stroke:#fde047,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef target fill:#059669,stroke:#34d399,stroke-width:2px,color:#ffffff,font-weight:bold;

    %% 1. 원천 데이터 수집 (Sources)
    subgraph S1 ["📥 1. 원천 데이터 수집 (Sources)"]
        RAW_FILE["📄 원천 파일 수집<br>(OCR 수료증/영수증, 엑셀 원장, 무역전문)"]:::raw
        RAW_SYS["🔐 시스템 원천 데이터<br>(그룹웨어 메신저, 회의록, 지점이동)"]:::raw
        RAW_MES["🏭 생산/제조 원천 데이터<br>(생산지시서, 공정라우팅, 작업실적, 설비/금형)"]:::raw
        RAW_SCM["🏢 영업/SCM 원천 데이터<br>(영업견적, 수주서, 구매발주서, 바코드)"]:::raw
        RAW_FIN["💰 재무/인사 원천 데이터<br>(회계전표, 세금계산서, 법인카드, 근태/4대보험)"]:::raw
    end

    %% 2. 원자적 검증 및 락 및 큐 (Staging Tables)
    subgraph S2 ["⚡ 2. 원자적 검증 및 락 및 큐 (Staging Tables)"]
        STG_QUEUE["📥 로컬 동기화 대기열<br>(IndexedDB OfflineQueue, ServiceWorker)"]:::staging
        STG_LOCK["🔒 물리 트랜잭션 잠금<br>(비관적 재고 락, CFO 중복승인 방지)"]:::staging
        STG_OUTBOX["⚡ 이벤트 아웃박스 및 보안가드<br>(Transactional Outbox, Custom Claims, BOLA)"]:::staging
    end

    %% 3. 핵심 트랜잭션 및 연산 (Processed Tables)
    subgraph S3 ["⚙️ 3. 핵심 트랜잭션 및 연산 (Processed Tables)"]
        PRC_SCM["🚚 SCM/물류 처리 파이프라인<br>(1-클릭 출하승인, 입고검수, 창고이동, 루트추적)"]:::processed
        PRC_MRP["⚙️ MRP II 수직 전개 엔진<br>(N-Level BOM 폭파, MaxDepth 가드, 부족자재 계산)"]:::processed
        PRC_FIN["💸 재무/세무/급여 처리 파이프라인<br>(감가상각 정률법, 부가세/원천세 대사, 급여 공제)"]:::processed
        PRC_WF["🏛️ 전자결재 승인 엔진<br>(금액/직급별 다단계 전결, 직권승인, 타임아웃)"]:::processed
    end

    %% 4. 무결성 원장 및 WORM 영구 보존 (Curated Tables)
    subgraph S4 ["🛡️ 4. 무결성 원장 및 WORM 보존 (Curated Tables)"]
        CUR_STOCK["📦 재고/SCM 실재고 원장<br>(파이어스토어 실재고 원장, 수불 이력)"]:::curated
        CUR_PAY["👥 급여 정산 원장<br>(월별 급여명세서 PayStub, 4대보험 정산원장)"]:::curated
        CUR_ACC["🧾 회계 원장 및 전표<br>(총계정원장, 분개전표, 팝빌 세금계산서)"]:::curated
        CUR_WORM["🛡️ WORM 무결성 감사 원장<br>(SHA-256 체인 해시 영구 무결성 감사 로그)"]:::curated
    end

    %% 5. 시각화 및 ML 모델 및 컴플라이언스 (Targets)
    subgraph S5 ["🚀 5. 시각화 및 ML 모델 및 컴플라이언스 (Targets)"]
        TRG_ML["🤖 ML 모델 및 인텔리전스<br>(Pareto 80/20 ABC 분석, 손익/수요 예측 모델)"]:::target
        TRG_DASH["📊 인터랙티브 대시보드<br>(경영진 대시보드, 물류/생산/회계/인사 현황 UI)"]:::target
        TRG_RPT["📝 컴플라이언스 및 감사 보고서<br>(UTF-8 BOM CSV 아카이빙, WORM 감사 보고서)"]:::target
    end

    %% 데이터 연결선 (Data Lineage Relay Lines)
    RAW_FILE --> STG_QUEUE
    RAW_SYS --> STG_QUEUE
    RAW_MES --> STG_LOCK
    RAW_SCM --> STG_OUTBOX
    RAW_FIN --> STG_OUTBOX

    STG_QUEUE --> PRC_SCM
    STG_LOCK --> PRC_MRP
    STG_OUTBOX --> PRC_FIN
    STG_OUTBOX --> PRC_WF

    PRC_SCM --> CUR_STOCK
    PRC_MRP --> CUR_STOCK
    PRC_FIN --> CUR_ACC
    PRC_FIN --> CUR_PAY
    PRC_WF --> CUR_WORM

    CUR_STOCK --> TRG_ML
    CUR_ACC --> TRG_ML
    CUR_STOCK --> TRG_DASH
    CUR_PAY --> TRG_DASH
    CUR_ACC --> TRG_DASH
    CUR_WORM --> TRG_RPT
\`\`\`

---

## 🧸 [한글 해설] 초등학생도 이해하는 5단계 전사 데이터 계보 설명

* **1. 원천 데이터 수집 (Sources) ➡️ "공장과 사무실에서 들어오는 각종 서류 상자" 📥**
  * 종이 영수증, 엑셀 파일, 출퇴근도장, 물품 주문서, 생산 지시서 등 회사 전체에서 발생하는 모든 진짜 원본 서류들이 들어오는 첫 번째 입구예요.

* **2. 원자적 검증 및 락 및 큐 (Staging Tables) ➡️ "입장 전 검사소와 일인용 자물쇠" ⚡**
  * 인터넷이 끊겨도 로컬 서류함(IndexedDB)에 잠시 보관해두고, 두 사람이 동시에 재고를 건드리지 못하게 상자를 물리 자물쇠(Pessimistic Lock)로 잠가서 데이터 꼬임을 막는 안전 검사소예요.

* **3. 핵심 트랜잭션 및 연산 (Processed Tables) ➡️ "조립 공장의 만능 계산 로봇" ⚙️**
  * 레고 부품 계산 로봇(MRP II BOM 폭파), 1-클릭 출하 승인 로봇, 사장님/부장님 도장 순서 검사 로봇(다단계 전결), 세금/4대보험 자동 공제 계산기 로봇이 열심히 계산을 수행해요.

* **4. 무결성 원장 및 WORM 영구 보존 (Curated Tables) ➡️ "지워지지 않는 마법 보물 창고" 🛡️**
  * 계산이 끝난 완벽한 재고 장부, 회계 전표, 급여 명세서, 그리고 나쁜 악당이 지우거나 바꿀 수 없게 SHA-256 자물쇠로 잠근 지워지지 않는 감사 장부(WORM)에 영구적으로 보존해요.

* **5. 시각화 및 ML 모델 및 컴플라이언스 (Targets) ➡️ "사장님용 스마트 전광판과 AI 예측 비서" 🚀**
  * 정제된 장부를 바탕으로 사장님이 한눈에 보는 알록달록한 대시보드 화면, 다음 달 매출과 부품 부족을 미리 알려주는 AI 예측 모델, 국세청 감사용 CSV 서류가 짜잔 하고 완성돼요!`;
  
  canvasData.nodes[node7Index].width = 3200;
  canvasData.nodes[node7Index].height = 2400;
}

fs.writeFileSync(canvasPath, JSON.stringify(canvasData, null, '\t'), 'utf8');
console.log('Canvas mindmap Node 7 successfully updated in Korean!');
