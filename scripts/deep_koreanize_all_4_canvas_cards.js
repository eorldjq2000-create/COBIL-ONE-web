const fs = require('fs');
const canvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';
const canvasData = JSON.parse(fs.readFileSync(canvasPath, 'utf8'));

console.log('================================================================');
console.log('🇰🇷 Deep Translating & Updating All 4 Canvas Cards into 100% Korean');
console.log('================================================================\n');

// 1. Node 3df86a8731f0ab86 (ERD Card)
const erdNodeIndex = canvasData.nodes.findIndex(n => n.id === '3df86a8731f0ab86');
if (erdNodeIndex !== -1) {
  canvasData.nodes[erdNodeIndex].text = `# 📊 COBIL-ONE 전사 데이터베이스 ERD (v6 최종 정밀 완결판)

본 문서는 COBIL-ONE 소스코드와 100% 대조 검증을 완료한 DB 스키마 및 엔티티 관계도입니다. **9대 오픈 API 및 5대 심층 비즈니스 연동 스키마(회계 전표, 외환차손익, 휴폐업 신용 가드, 자동 입고, MES 공정 기상 로그)**를 100% 한글 명세로 반영했습니다.

---

## 🗺️ 전체 시스템 ERD (한글 Mermaid 다이어그램)

\`\`\`mermaid
erDiagram
    Company ||--o{ Branch : "하위 지점 소유"
    Company ||--o{ AppUser : "소속 임직원"
    Company ||..o| AppUser : "대표 소유자 (master_uid)"
    AppUser ||--o{ JournalEntry : "전표 작성/승인"
    Company ||--o{ Client : "거래처 관리"
    Client ||--o{ SalesOrder : "발주 계약"
    SalesOrder ||--o{ GoodsReceipt : "택배 완료 시 자동 입고"
    AppUser ||--o{ AuditLog : "WORM 무결성 체인 기록"
    Company ||--o{ ExternalApiCache : "서킷 브레이커 & SWR 캐시"
    Company ||--o{ MesClimateLog : "공조기 자동 제어 기록"

    Company {
      string company_id PK
      string name
      string biz_no
      string owner_name
    }

    Client {
      string client_id PK
      string biz_no
      string nts_status "정상 | 휴업자 | 폐업자"
      boolean is_order_blocked "휴폐업 시 자동 True"
    }

    SalesOrder {
      string order_id PK
      string client_id FK
      string item_name
      string status "승인대기 | 승인완료 | 발주락"
    }

    GoodsReceipt {
      string receipt_id PK
      string order_id FK
      string invoice_no
      string delivery_step "접수 | 이동중 | 배달중 | 배달완료"
      number stock_increment
    }

    JournalEntry {
      string entry_id PK
      number debit_amount "차변: 원재료/경비"
      number credit_amount "대변: 외상매입금/결제액"
      number fx_gain "외환차익 9100"
      number fx_loss "외환차손 9400"
    }

    ExternalApiCache {
      string cache_key PK
      string api_type "국세청 | 환율 | 특일 | 날씨 | OCR"
      string sync_status "SYNCED | DELAYED_FALLBACK | MOCK_ACTIVE"
    }
\`\`\`

---

## 🗂️ 100% 한글 테이블 스키마 및 저장소 분류

| 엔티티 명칭 | 한글 설명 | 스토리지 기술 | 비즈니스 무결성 가이드 |
| :--- | :--- | :--- | :--- |
| **\`Company\`** | 기업 최상위 멀티테넌트 원장 | Firestore | 마스터 사용자 순환 참조 2단계 트랜잭션 분리 |
| **\`Client\`** | 매입/매출 거래처 원장 | Firestore | **국세청 API 연동으로 휴/폐업 시 발주 차단 락(Block) 자동 발동** |
| **\`JournalEntry\`** | 복식부기 회계 원장 | Firestore / RDB | **OCR 자동 분개 차대변 대차평형 검증 & 외환차손익(9100/9400) 연산** |
| **\`GoodsReceipt\`** | 택배 연동 입고 및 재고 원장 | Firestore | **스마트택배 배달 완료(Level 4) 수신 시 구매입고 및 재고 수량 자동 증분** |
| **\`ExternalApiCache\`** | 외부 API 프록시 캐시 | Redis / IndexedDB | **Circuit Breaker (3회 연속 에러 시 30초 서킷 오픈) & SWR 캐싱** |
| **\`MesClimateLog\`** | 스마트팩토리 공정 센서 | Firestore | **기상청 온습도/PM10 수집 시 공조기(HVAC) 자동 가동 트리거** |
| **\`AuditLog\`** | WORM 무결성 감사 원장 | WORM / Firestore | **SHA-256 체인 해시 기반 영구 무결성 감사 아카이빙** |
`;
  console.log('[✓ 1/4] ERD Card (3df86a8731f0ab86) 100% 한글화 & 최신화 완료');
}

// 2. Node 7864d9cd9e2b287a (ERP Integration & Exception Flow)
const erpFlowNodeIndex = canvasData.nodes.findIndex(n => n.id === '7864d9cd9e2b287a');
if (erpFlowNodeIndex !== -1) {
  canvasData.nodes[erpFlowNodeIndex].text = `# 🗺️ 코빌원 B2B ERP 전체 기능 및 예외(오류) 처리 흐름도 (한글 해설서)

본 문서는 ERP 전체 시스템의 정상 가동 흐름뿐만 아니라, **네트워크 단절, 재고 부족, 휴폐업 거래처 차단, 서킷 브레이커 발동 등 비즈니스 예외 및 오류 발생 시** 시스템이 어떻게 예외를 감지하고 롤백/차단/격리(DLQ)하는지 명시한 100% 한글 통합 흐름도입니다.

---

## 🔍 범례 (Legend)

* **녹색선 (-->|성공/정상|)**: 정상 비즈니스 시나리오 및 데이터 영구 반영 경로
* **적색선 (-->|오류/차단|)**: 휴폐업 차단, 가용량 부족, 네트워크 끊김 시 안전 차단 및 롤백/격리 경로
* **보라색선 (-->|비동기/배경|)**: 백그라운드 크론 스케줄러 및 아웃박스 이벤트 릴레이 가동

---

## 🗺️ 코빌원 ERP 전체 통합 및 예외 처리 흐름도 (한글 Mermaid)

\`\`\`mermaid
%%{init: {'theme': 'dark', 'themeVariables': { 'edgeLabelBackground': '#0f172a', 'edgeLabelColor': '#ffffff', 'edgeColor': '#94a3b8' }}}%%

graph TD
    classDef start fill:#1e293b,stroke:#64748b,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef check fill:#1e3a8a,stroke:#3b82f6,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef success fill:#064e3b,stroke:#34d399,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef fail fill:#7f1d1d,stroke:#f87171,stroke-width:2px,color:#ffffff,font-weight:bold;

    START["🚀 사용자 요청 시작<br>(견적/수주/전표/발주/출하/입고)"]:::start

    START --> CHK_AUTH["🔐 1. 인증 및 권한 검증<br>(Firebase JWT & Custom Claims)"]:::check
    
    CHK_AUTH -->|성공| CHK_NTS["🏢 2. 거래처 국세청 상태 검증<br>(supplierCreditGuard.ts)"]:::check
    CHK_AUTH -->|실패: 권한 없음| ERR_AUTH["🛑 401/403 접근 거부<br>(보안 감사 로그 기록)"]:::fail

    CHK_NTS -->|정상 사업자| CHK_PROXY["🛡️ 3. 탄력적 API 프록시 통과<br>(apiProxy.ts)"]:::check
    CHK_NTS -->|⚠️ 휴업/폐업 감지| ERR_NTS["🔒 발주 락 및 위험 알림 팝업<br>(CreditRiskAlarmBanner UI)"]:::fail

    CHK_PROXY -->|서킷 정상 / SYNCED| CHK_STOCK["📦 4. 비관적 재고 락 검증<br>(Pessimistic Lock)"]:::check
    CHK_PROXY -->|서킷 오픈 / 장애| FALLBACK["🛡️ SWR 캐시 & 무키 폴백 전환<br>(MOCK_ACTIVE 100% 동작)"]:::success

    CHK_STOCK -->|가용 재고 충분| EXEC_TRANS["⚙️ 5. 핵심 비즈니스 트랜잭션 연산<br>(OCR 자동분개 / 외환차손익 / 휴일수당)"]:::success
    CHK_STOCK -->|재고 부족| ERR_STOCK["🚨 재고 부족 트랜잭션 롤백<br>(구매 요청 즉시 생성)"]:::fail

    FALLBACK --> EXEC_TRANS

    EXEC_TRANS -->|연산 성공| SAVE_LEDGER["🛡️ 6. 무결성 원장 영구 저장<br>(파이어스토어 원장 & SHA-256 체인 해시)"]:::success
    EXEC_TRANS -->|트랜잭션 오류| ROLLBACK["🔄 원자적 트랜잭션 전체 롤백<br>(이벤트 아웃박스 DLQ 격리)"]:::fail

    SAVE_LEDGER --> DONE["🎉 최종 처리 완료<br>(i18n UI 업데이트 & 알림톡 발송)"]:::success
\`\`\`

---

## 📖 예외 처리 상세 해설표

| 예외 발생 상황 | 시스템 예외 감지 방식 | 자동 대응 및 안전 처리 메커니즘 |
| :--- | :--- | :--- |
| **거래처 휴/폐업** | 국세청 API 및 \`supplierCreditGuard\` 검증 | **신규 발주 락(Block) 차단 및 붉은색 경고 배너 팝업 즉시 발동** |
| **외부 API 장애/점검** | 3회 연속 통신 실패 시 Circuit Breaker 발동 | **30초간 서킷 오픈 후 SWR 캐시 및 무키 폴백 모드로 100% 자동 우회** |
| **재고 수량 부족** | 비관적 재고 락(Pessimistic Lock) 검증 | **재고 차감 전체 롤백 및 자재 구매 승인 요청 자동 생성** |
| **권한 위변조 (BOLA)** | Firebase Custom Claims 이중 검증 | **즉시 요청 차단 후 SHA-256 보안 감사 원장에 영구 기록** |
`;
  console.log('[✓ 2/4] ERP Integration Flow Card (7864d9cd9e2b287a) 100% 한글화 & 최신화 완료');
}

// 3. Node b9e296b688637edf (Data Lineage Card)
const lineageNodeIndex = canvasData.nodes.findIndex(n => n.id === 'b9e296b688637edf');
if (lineageNodeIndex !== -1) {
  canvasData.nodes[lineageNodeIndex].text = `# 🗺️ COBIL-ONE 전사 96개 모듈 마스터 데이터 계보 (Data Lineage Flow - v5 최신 정밀 한글판)

\`\`\`mermaid
%%{init: {'theme': 'dark', 'themeVariables': { 'edgeLabelBackground': '#0f172a', 'edgeLabelColor': '#ffffff', 'edgeColor': '#94a3b8' }}}%%

graph LR
    classDef raw fill:#1e293b,stroke:#475569,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef staging fill:#991b1b,stroke:#f87171,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef processed fill:#c2410c,stroke:#fb923c,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef curated fill:#854d0e,stroke:#fde047,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef target fill:#065f46,stroke:#34d399,stroke-width:2px,color:#ffffff,font-weight:bold;

    subgraph S1 ["📥 1. 원천 데이터 수집"]
        R_FILE["📄 전자문서/원장<br>(OCR 수료증, 엑셀 은행원장)"]:::raw
        R_SCM["🏢 SCM/영업 원천<br>(견적서, 수주서, 발주서, 바코드)"]:::raw
        R_MES["🏭 MES/생산 원천<br>(생산지시서, 공정실적, 온습도)"]:::raw
        R_FIN["💰 재무/인사 원천<br>(분개전표, 카드내역, 근태기록)"]:::raw
    end

    subgraph S2 ["⚡ 2. 원자적 검증 & 보안"]
        ST_Q["📥 오프라인 동기화 큐<br>(IndexedDB)"]:::staging
        ST_L["🔒 비관적 재고 락<br>(Pessimistic Lock)"]:::staging
        ST_P["🛡️ 탄력적 API 프록시<br>(Circuit Breaker)"]:::staging
    end

    subgraph S3 ["⚙️ 3. 핵심 비즈니스 연산"]
        PR_LOGIS["🚚 SCM/입고 파이프라인<br>(배달완료 자동입고 & 권역분류)"]:::processed
        PR_MRP["⚙️ MRP II 연산 엔진<br>(N-Level BOM 폭파)"]:::processed
        PR_FIN["💸 재무/세무/급여 파이프라인<br>(OCR자동분개, 외환차손익, 휴일수당)"]:::processed
        PR_MES["🏭 MES 공정 환경 제어<br>(공조기 자동 가동)"]:::processed
    end

    subgraph S4 ["🛡️ 4. 무결성 원장 보존"]
        CR_STOCK["📦 재고 실재고 원장"]:::curated
        CR_ACC["🧾 복식부기 회계 원장"]:::curated
        CR_PAY["👥 급여/근태 정산 원장"]:::curated
        CR_WORM["🛡️ WORM 감사 원장"]:::curated
    end

    subgraph S5 ["🚀 5. 시각화 & 인텔리전스"]
        TG_ML["🤖 ML 수요/손익 예측"]:::target
        TG_DASH["📊 실시간 경영 대시보드"]:::target
        TG_RPT["📝 WORM 감사 보고서"]:::target
    end

    R_FILE --> ST_Q
    R_SCM --> ST_P
    R_MES --> ST_L
    R_FIN --> ST_P

    ST_Q --> PR_LOGIS
    ST_P --> PR_FIN
    ST_P --> PR_MES
    ST_L --> PR_MRP

    PR_LOGIS --> CR_STOCK
    PR_MRP --> CR_STOCK
    PR_FIN --> CR_ACC
    PR_FIN --> CR_PAY
    PR_MES --> CR_STOCK

    CR_STOCK --> TG_ML
    CR_ACC --> TG_ML
    CR_STOCK --> TG_DASH
    CR_ACC --> TG_DASH
    CR_PAY --> TG_DASH
    CR_WORM --> TG_RPT
\`\`\`

---

## 🧸 5단계 전사 데이터 계보 한글 명세표

| 계보 단계 | 주요 역할 및 처리 내용 | 핵심 반영 기술 모듈 |
| :--- | :--- | :--- |
| **1. 원천 데이터 수집** | 서류 스캔, 영업/생산 원장, 외부 9대 오픈 API 수집 | \`apiProxy.ts\`, Clova/Upstage OCR |
| **2. 원자적 검증 & 보안** | 동시성 락, 오프라인 큐, 서킷 브레이커, 휴폐업 차단 | \`supplierCreditGuard.ts\`, IndexedDB |
| **3. 핵심 비즈니스 연산** | OCR 복식부기 분개, 외환차손익, 자동입고, 휴일수당, MES공조 | \`ocrJournalAutoEntry\`, \`autoGoodsReceipt\` |
| **4. 무결성 원장 보존** | 파이어스토어 회계/재고/급여 원장 및 SHA-256 감사원장 | \`AuditLogPayload\`, Firebase Admin |
| **5. 시각화 & 인텔리전스** | 실시간 경영 대시보드, ML 손익예측, CSV 감사보고서 | Next.js App Router, i18n Dashboard |
`;
  console.log('[✓ 3/4] Data Lineage Card (b9e296b688637edf) 100% 한글화 & 최신화 완료');
}

// 4. Node fd1b5983a6518664 (IT Knowledge Map & Exception Flow)
const techNodeIndex = canvasData.nodes.findIndex(n => n.id === 'fd1b5983a6518664');
if (techNodeIndex !== -1) {
  canvasData.nodes[techNodeIndex].text = `# 🗺️ 기술노트 IT 지식 지도 및 예외(오류) 연동 흐름도 (한글 정밀판)

본 문서는 IT 소프트웨어 개발, 컴퓨터 구조, 네트워크, 시스템 아키텍처 등 IT 핵심 이론의 정상 흐름뿐만 아니라, **메모리 고갈(OOM), 서버 장애, API 쿼터 초과 등 비즈니스 예외 발생 시** 시스템이 이를 어떻게 감지하고 차단/복구하는지 기술한 100% 한글 통합 지도입니다.

---

## 🔍 범례 (Legend)

* **녹색선 (-->|성공/정상|)**: 정상 시스템 실행 및 데이터 처리 경로
* **적색선 (-->|오류/차단|)**: 메모리 고갈, 서킷 오픈, 권한 거부 시 안전 차단 및 복구 경로
* **보라색선 (-->|비동기/배경|)**: 백그라운드 헬스체크 및 캐시 갱신 가동

---

## 🗺️ IT 기술 지도 및 예외 복구 흐름도 (한글 Mermaid)

\`\`\`mermaid
%%{init: {'theme': 'dark', 'themeVariables': { 'edgeLabelBackground': '#0f172a', 'edgeLabelColor': '#ffffff', 'edgeColor': '#94a3b8' }}}%%

graph TD
    classDef start fill:#1e293b,stroke:#64748b,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef core fill:#1e3a8a,stroke:#3b82f6,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef pass fill:#064e3b,stroke:#34d399,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef error fill:#7f1d1d,stroke:#f87171,stroke-width:2px,color:#ffffff,font-weight:bold;

    REQ["🌐 시스템 요청 수신<br>(클라이언트 HTTP/gRPC)"]:::start

    REQ --> MEM_CHK["🧠 1. 메모리 및 CPU 리소스 검증<br>(OOM Guard & Throttling)"]:::core
    
    MEM_CHK -->|자원 정상| NET_CHK["📡 2. 네트워크 및 API 상태 검증<br>(Resilient Circuit Breaker)"]:::core
    MEM_CHK -->|🚨 메모리 고갈 위기| ERR_OOM["🔒 가비지 컬렉션(GC) 수동 트리거<br>(캐시 세션 자동 도려내기)"]:::error

    NET_CHK -->|통신 정상| DB_TRANS["💾 3. DB 트랜잭션 & 무결성 연산<br>(원자적 ACID 처리)"]:::pass
    NET_CHK -->|⚡ 서킷 오픈 (3회 장애)| ERR_NET["🛡️ SWR 캐시 및 무키 폴백 반환<br>(MOCK_ACTIVE 모드 전환)"]:::pass

    ERR_NET --> DB_TRANS

    DB_TRANS -->|트랜잭션 성공| LOG_WORM["🛡️ 4. WORM 감사 로그 영구 기록<br>(SHA-256 체인 해시)"]:::pass
    DB_TRANS -->|충돌 발생| ERR_ROLLBACK["🔄 비관적 락 전체 롤백<br>(재시도 지연 큐 할당)"]:::error

    LOG_WORM --> FINISH["🎉 정상 응답 반환<br>(200 OK & i18n 데이터)"]:::pass
\`\`\`

---

## 📖 IT 예외 처리 및 복구 기술표

| IT 예외 유형 | 원인 및 모니터링 수단 | 자동 복구 메커니즘 |
| :--- | :--- | :--- |
| **메모리 고갈 (OOM)** | 대용량 Excel/OCR 파싱 시 스택 오버플로우 | 메모리 임계치 도달 시 캐시 세션 즉시 도려내기 & GC 가동 |
| **외부 API 쿼터 초과** | 공공데이터포털/스마트택배 일일 호출 제한 | **30초 Circuit Breaker 오픈 후 SWR Caching & 무키 폴백으로 100% 서비스 보장** |
| **DB 동시성 충돌** | 동일 재고 품목에 대한 수불 동시 입력 | **비관적 재고 락(Pessimistic Lock)으로 트랜잭션 순차화 및 롤백** |
`;
  console.log('[✓ 4/4] IT Tech Knowledge Card (fd1b5983a6518664) 100% 한글화 & 최신화 완료');
}

fs.writeFileSync(canvasPath, JSON.stringify(canvasData, null, 2), 'utf8');

console.log('\n================================================================');
console.log('🎉 ALL 4 CANVAS CARDS & INTERNAL TABLES 100% KOREAN & UPDATED!');
console.log('================================================================\n');
