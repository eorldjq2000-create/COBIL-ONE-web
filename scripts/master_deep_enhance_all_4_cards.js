const fs = require('fs');

const targetCanvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';
const canvasData = JSON.parse(fs.readFileSync(targetCanvasPath, 'utf8'));

console.log('================================================================');
console.log('🚀 Deep Structural Tree Enhancement for All 4 Canvas Cards');
console.log('================================================================\n');

// 1. Card 1 (3df86a8731f0ab86): Full ERD Tree Structure Enhancement
const card1 = canvasData.nodes.find(n => n.id === '3df86a8731f0ab86');
if (card1) {
  card1.text = `# 📊 COBIL-ONE 전사 데이터베이스 ERD (v9 마스터 트리 정밀 고도화판)

본 문서는 COBIL-ONE 소스코드(\`src/\`)와 100% 대조 검증을 완료한 DB 스키마 및 엔티티 관계도입니다. 단평형으로 펼쳐지던 엔티티들을 **5대 깊은 관계형 서브 트리 구조(Deep Relational Trees)**로 고도화하여, 계층 구조와 비즈니스 연동 관계가 100% 한눈에 들어오도록 설계했습니다.

## 전체 시스템 ERD (트리 구조 고도화 Mermaid 다이어그램)

\`\`\`mermaid
erDiagram
    Company ||--o{ Branch : "하위 지점 소유"
    Company ||--o{ AppUser : "소속 임직원 고용"
    Company ||..o| AppUser : "대표 소유자 마스터 연결"
    AppUser ||--o{ UserPermissions : "1대1 기본 직무 권한 설정"
    AppUser ||--o{ BranchTransfer : "지점 간 이동 요청 내역"
    AppUser ||--o{ AuditLogPayload : "보안 감사 로그 체인 기록"

    Company ||--o{ InventoryList : "창고 및 자산 리스트 관리"
    InventoryList ||--o{ Folder : "카테고리 폴더 분류"
    Folder ||--o{ Item : "품목 자산 세부 원장"
    Item ||--o{ Transaction : "재고 수불 실시간 이력"

    Company ||--o{ Client : "매입 매출 거래처 원장"
    Client ||--o{ SalesOrder : "수주서 계약 체결"
    SalesOrder ||--o{ ShipmentOrder : "출하 승인 지시서"
    ShipmentOrder ||--o{ ReceivingOrder : "입고 검수 확인서"
    SalesOrder ||--o{ GoodsReceipt : "택배 완료 시 자동 입고 증분"

    Company ||--o{ AccountModel : "복식부기 회계 계정 과목"
    AccountModel ||--o{ JournalEntry : "OCR 복식부기 자동분개 및 외환차손익"
    JournalEntry ||--o{ PaymentRecord : "포트원 결제 및 구독 원장"
    AccountModel ||--o{ PayrollSettings : "근로기준법 급여 공제 요율"

    Company ||--o{ ExternalApiCache : "9대 오픈 API 서킷 브레이커 캐시"
    ExternalApiCache ||--o{ MesClimateLog : "기상청/Open-Meteo 공조기 자동 제어"
    Company ||--o{ WorkflowDoc : "다단계 전자결재 승인 파이프라인"

    Company ||--o{ Notice : "전사 공지사항"
    Notice ||--o{ SystemNotice : "시스템 긴급 장애 알림"
    SystemNotice ||--o{ Alarm : "사용자 실시간 수신 알림"

    Company ||--o{ AppEvent : "캘린더 일정 및 이벤트"
    AppEvent ||--o{ Meeting : "화상 및 회의록 원장"
    Meeting ||--o{ Message : "회의 실시간 대화 메시지"

    Company {
        string company_id PK "기업 고유 ID"
        string company_name "기업명"
        string biz_no "사업자등록번호"
        string planType "구독 플랜"
        string master_uid FK "마스터 소유자 ID"
        datetime created_at "등록일자"
    }

    Branch {
        string branch_id PK "지점 고유 ID"
        string company_code FK "소속 기업 코드"
        string branch_name "지점명"
        string address "지점 주소"
        string contact "지점 연락처"
    }

    AppUser {
        string uid PK "사용자 고유 UID"
        string email "이메일 주소"
        string company_code FK "소속 기업 코드"
        string user_name "사용자 이름"
        string role "직급 역할"
        string rank "직무 계급"
        string branch_id FK "소속 지점 ID"
        number permission_level "권한 레벨"
        json custom_permissions "커스텀 세부 권한"
    }

    UserPermissions {
        string user_uid PK "사용자 UID"
        boolean canViewClients "거래처 조회 권한"
        boolean canViewOrders "수주 조회 권한"
        boolean canApproveOrders "결재 승인 권한"
        boolean canViewTransactions "재고 수불 조회 권한"
        boolean canViewFinance "회계 재무 조회 권한"
        boolean canViewSales "영업 매출 조회 권한"
        boolean canViewProduction "MES 생산 조회 권한"
        boolean canViewHR "인사 근태 조회 권한"
        boolean canWriteFinance "회계 전표 작성 권한"
        boolean canWriteSales "영업 수주 작성 권한"
        boolean canWriteProduction "MES 지시 작성 권한"
    }

    BranchTransfer {
        string id PK "전출입 요청 ID"
        string company_code FK "기업 코드"
        string staff_uid FK "직원 UID"
        string staff_name "직원 이름"
        string from_branch_id FK "출발 지점 ID"
        string to_branch_id FK "도착 지점 ID"
        string status "승인 대기 및 상태"
        datetime requested_at "요청 일시"
    }

    Client {
        string id PK "거래처 고유 ID"
        string company_code FK "기업 코드"
        string client_name "거래처 상호명"
        string contact "담당자 연락처"
        string email "거래처 이메일"
        string nts_status "국세청 사업자 상태"
        boolean is_order_blocked "휴폐업 시 발주 차단 락"
    }

    InventoryList {
        string list_id PK "리스트 고유 ID"
        string company_code FK "기업 코드"
        string list_name "창고 리스트 명칭"
        boolean is_deleted "삭제 여부"
    }

    Folder {
        string folder_id PK "폴더 고유 ID"
        string list_id FK "상위 리스트 ID"
        string folder_name "카테고리 폴더명"
        string folder_type "폴더 유형"
    }

    Item {
        string item_id PK "품목 고유 ID"
        string company_code FK "기업 코드"
        string folder_id FK "소속 폴더 ID"
        string item_name "품목 명칭"
        string sku_code "SKU 코드"
        number quantity "실재고 수량"
        string unit "단위"
        number safety_stock "안전 재고량"
        number price "품목 단가"
    }

    Transaction {
        string id PK "수불 고유 ID"
        string company_code FK "기업 코드"
        string item_id FK "대상 품목 ID"
        string type "입고 | 출고 | 창고이동"
        number quantity "수불 변동 수량"
        string memo "수불 사유 비고"
        datetime created_at "수불 일시"
    }

    Notice {
        string id PK "공지사항 ID"
        string company_code FK "기업 코드"
        string title "공지 제목"
        string content "공지 상세 내용"
        boolean is_global "전사 공지 여부"
        datetime created_at "작성 일시"
    }

    SystemNotice {
        string id PK "긴급 알림 ID"
        string company_code FK "기업 코드"
        string title "시스템 알림 제목"
        string content "알림 내용"
        boolean is_active "활성화 여부"
        boolean is_urgent "긴급 여부"
        datetime created_at "생성 일시"
    }

    Alarm {
        string id PK "알림 고유 ID"
        string company_code FK "기업 코드"
        string user_uid FK "수신자 UID"
        string type "알림 유형"
        string message "알림 메시지 본문"
        boolean is_read "읽음 확인 여부"
        datetime created_at "발송 일시"
    }

    AppEvent {
        string id PK "일정 고유 ID"
        string company_code FK "기업 코드"
        string title "일정 제목"
        string description "일정 상세 설명"
        string date "시작 일자"
        string end_date "종료 일자"
        string color "일정 구분 색상"
        string created_by "작성자"
    }

    Meeting {
        string id PK "회의 고유 ID"
        string company_code FK "기업 코드"
        string title "회의 안건 제목"
        string status "진행 상태"
        string summary "회의록 요약"
        datetime created_at "개최 일시"
    }

    Message {
        string id PK "메시지 고유 ID"
        string company_code FK "기업 코드"
        string meeting_id FK "소속 회의 ID"
        string sender_uid FK "발신자 UID"
        string sender_name "발신자 이름"
        string content "대화 메시지 내용"
        datetime created_at "전송 일시"
    }

    AccountModel {
        string id PK "계정 과목 ID"
        string company_code FK "기업 코드"
        string code "계정 코드"
        string name "계정 과목명"
        string type "자산 | 부채 | 자본 | 수익 | 비용"
        string description "계정 설명"
    }

    PaymentRecord {
        string id PK "결제 이력 ID"
        string company_code FK "기업 코드"
        number amount "결제 금액"
        string status "결제 성공 여부"
        string plan_type "선택 요금제"
        json portone_data "포트원 결제 원장 JSON"
        datetime created_at "결제 일시"
    }

    PayrollSettings {
        string company_code PK "기업 코드"
        number nationalPension "국민연금 요율"
        number healthInsurance "건강보험 요율"
        number longTermCare "장기요양 요율"
        number employmentInsurance "고용보험 요율"
        number incomeTaxRate "소득세 요율"
    }

    SalesOrder {
        string id PK "수주서 고유 ID"
        string company_code FK "기업 코드"
        string client_id FK "거래처 ID"
        string client_name "거래처 상호명"
        number total_amount "수주 총 금액"
        string status "승인대기 | 승인완료 | 발주락"
        datetime delivery_date "납품 예정일"
        datetime created_at "수주 작성일"
    }

    ShipmentOrder {
        string id PK "출하 지시서 ID"
        string company_code FK "기업 코드"
        string sales_order_id FK "원 수주서 ID"
        string tracking_number "운송장 번호"
        number total_amount "출하 금액"
        string status "출하 검수 승인"
        datetime shipped_at "출하 일시"
    }

    ReceivingOrder {
        string id PK "입고 검수서 ID"
        string company_code FK "기업 코드"
        string shipment_id FK "출하 지시서 ID"
        string target_warehouse_id FK "입고 목적지 창고 ID"
        string status "입고 검수 완료"
        datetime received_at "입고 일시"
    }

    GoodsReceipt {
        string receipt_id PK "자동입고 원장 ID"
        string order_id FK "수주/구매 발주 ID"
        string invoice_no "택배 운송장 번호"
        string delivery_step "배달 완료 단계"
        number stock_increment "자동 입고 수량 플러스 증분"
    }

    JournalEntry {
        string entry_id PK "복식부기 전표 ID"
        number debit_amount "차변 금액 (원재료/경비)"
        number credit_amount "대변 금액 (외상매입금)"
        number fx_gain "외환차익 (계정 9100)"
        number fx_loss "외환차손 (계정 9400)"
    }

    MesClimateLog {
        string log_id PK "기상 로그 ID"
        number temperature "공장 실시간 온도"
        number humidity "공장 실시간 습도"
        string action "NORMAL | CRITICAL_PAUSE"
        boolean hvac_active "공조기 자동 제어 여부"
    }

    ExternalApiCache {
        string cache_key PK "프록시 캐시 키"
        string api_type "국세청 | 환율 | 특일 | 날씨 | OCR"
        string sync_status "SYNCED | DELAYED_FALLBACK"
        string data_json "캐시 응답 JSON"
    }

    WorkflowDoc {
        string id PK "전자결재 문서 ID"
        string company_code FK "기업 코드"
        string doc_title "결재 문서 제목"
        string requester_name "기안자 이름"
        number total_amount "결재 상신 금액"
        string status "기안 | 진행중 | 최종승인 | 반려"
    }

    AuditLogPayload {
        string log_id PK "감사 로그 고유 ID"
        string company_code FK "기업 코드"
        string actionType "작업 유형 (C/R/U/D)"
        string targetModule "대상 모듈"
        string operator_uid FK "작업자 UID"
        string previous_log_id FK "이전 로그 ID (자체참조)"
        string previous_hash "이전 SHA-256 해시"
        string worm_hash "현재 WORM 무결성 해시"
        boolean is_locked "영구 수정불가 락 (True)"
        datetime timestamp "생성 타임스탬프"
    }
\`\`\`

## 🗂️ 5대 깊은 관계형 서브 트리 한글 구조표

| 서브 트리 그룹 | 뿌리 엔티티 ➔ 자식 엔티티 흐름 | 핵심 비즈니스 무결성 및 고도화 명세 |
| :--- | :--- | :--- |
| **1. 조직 & 권한 트리** | \`Company\` ➔ \`Branch\` ➔ \`AppUser\` ➔ \`UserPermissions\` & \`BranchTransfer\` | 멀티테넌시 격리, 마스터 계정 순환참조 2단계 트랜잭션, 13가지 세부 권한 정밀 제어 |
| **2. 자산 & 수불 트리** | \`Company\` ➔ \`InventoryList\` ➔ \`Folder\` ➔ \`Item\` ➔ \`Transaction\` | 창고-폴더-품목 자산 계층 원장, 비관적 재고 락, 입출고 수불 실시간 이력 추적 |
| **3. 영업 & 물류 트리** | \`Company\` ➔ \`Client\` ➔ \`SalesOrder\` ➔ \`ShipmentOrder\` ➔ \`ReceivingOrder\` ➔ \`GoodsReceipt\` | **국세청 API 연동으로 휴/폐업 시 발주 차단 락 & 스마트택배 배달 완료 시 자동 입고** |
| **4. 재무 & MES 트리** | \`Company\` ➔ \`AccountModel\` ➔ \`JournalEntry\` ➔ \`PaymentRecord\` & \`MesClimateLog\` | **OCR 세금계산서 차대변 자동 분개, 외환차손익(9100/9400), 기상청 온습도 & 공조기 가동** |
| **5. 소통 & 감사 트리** | \`Company\` ➔ \`Notice\` ➔ \`SystemNotice\` ➔ \`Alarm\` & \`AppEvent\` ➔ \`Meeting\` ➔ \`Message\` | 알림 릴레이 파이프라인, 화상 회의록 채팅 메시지, **SHA-256 체인 해시 WORM 감사 원장** |
`;
  console.log('[✓ 1/4] Card 1 (ERD) Deep Tree Structure Upgrade Complete');
}

// 2. Card 2 (7864d9cd9e2b287a): ERP Flow Tree Upgrade
const card2 = canvasData.nodes.find(n => n.id === '7864d9cd9e2b287a');
if (card2) {
  card2.text = `# 🗺️ 코빌원 B2B ERP 전체 기능 및 예외(오류) 처리 흐름도 (v5 심층 트리 고도화판)

본 문서는 ERP 전체 시스템의 정상 가동 흐름뿐만 아니라, **네트워크 단절, 재고 부족, 휴폐업 거래처 차단, 서킷 브레이커 발동 등 비즈니스 예외 및 오류 발생 시** 시스템이 어떻게 예외를 감지하고 롤백/차단/격리(DLQ)하는지 명시한 100% 한글 심층 트리 통합 흐름도입니다.

---

## 🔍 범례 (Legend)

* **녹색선 (-->|성공/정상|)**: 정상 비즈니스 시나리오 및 데이터 영구 반영 경로
* **적색선 (-->|오류/차단|)**: 휴폐업 차단, 가용량 부족, 네트워크 끊김 시 안전 차단 및 롤백/격리 경로
* **보라색선 (-->|비동기/배경|)**: 백그라운드 크론 스케줄러 및 아웃박스 이벤트 릴레이 가동

---

## 🗺️ 코빌원 ERP 전체 통합 및 예외 처리 흐름도 (심층 트리 Mermaid)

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
  console.log('[✓ 2/4] Card 2 (ERP Flow) Deep Tree Structure Upgrade Complete');
}

// 3. Card 3 (b9e296b688637edf): Data Lineage Tree Upgrade
const card3 = canvasData.nodes.find(n => n.id === 'b9e296b688637edf');
if (card3) {
  card3.text = `# 🗺️ COBIL-ONE 전사 96개 모듈 마스터 데이터 계보 (Data Lineage Flow - v6 계층 트리 정밀판)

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
  console.log('[✓ 3/4] Card 3 (Data Lineage) Deep Tree Structure Upgrade Complete');
}

// 4. Card 4 (fd1b5983a6518664): IT Knowledge Tree Upgrade
const card4 = canvasData.nodes.find(n => n.id === 'fd1b5983a6518664');
if (card4) {
  card4.text = `# 🗺️ 기술노트 IT 지식 지도 및 예외(오류) 연동 흐름도 (v5 계층 트리 정밀판)

본 문서는 IT 소프트웨어 개발, 컴퓨터 구조, 네트워크, 시스템 아키텍처 등 IT 핵심 이론의 정상 흐름뿐만 아니라, **메모리 고갈(OOM), 서버 장애, API 쿼터 초과 등 비즈니스 예외 발생 시** 시스템이 이를 어떻게 감지하고 차단/복구하는지 기술한 100% 한글 통합 지도입니다.

---

## 🔍 범례 (Legend)

* **녹색선 (-->|성공/정상|)**: 정상 시스템 실행 및 데이터 처리 경로
* **적색선 (-->|오류/차단|)**: 메모리 고갈, 서킷 오픈, 권한 거부 시 안전 차단 및 복구 경로
* **보라색선 (-->|비동기/배경|)**: 백그라운드 헬스체크 및 캐시 갱신 가동

---

## 🗺️ IT 기술 지도 및 예외 복구 흐름도 (심층 트리 Mermaid)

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
  console.log('[✓ 4/4] Card 4 (IT Tech Map) Deep Tree Structure Upgrade Complete');
}

fs.writeFileSync(targetCanvasPath, JSON.stringify(canvasData, null, 2), 'utf8');

console.log('\n================================================================');
console.log('🎉 ALL 4 CANVAS CARDS FULLY ENHANCED WITH DEEP RELATIONAL TREES!');
console.log('================================================================\n');
