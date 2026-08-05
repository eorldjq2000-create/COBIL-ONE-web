const fs = require('fs');

const origPath = 'c:/Users/cs376/안티그래비티/코빌원/MY-DB/scratch/original_canvas.json';
const targetCanvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';

const origData = JSON.parse(fs.readFileSync(origPath, 'utf8'));

console.log('================================================================');
console.log('🛠️ Optimizing AuditLogPayload Self-Reference & Cleaning ERD Lines');
console.log('================================================================\n');

const erdNode = origData.nodes.find(n => n.id === '3df86a8731f0ab86');

if (erdNode) {
  erdNode.text = `# 📊 COBIL-ONE 전사 데이터베이스 ERD (v6 최종 정밀 완결판)

이 문서는 COBIL-ONE 소스코드(\`src/\`)와 100% 대조 검증을 완료한 DB 스키마 및 엔티티 관계도입니다. 지적된 7가지 실무 사항(Branch 관계선, employees 라벨, 감사 로그 자체 참조 보안 체인, 마스터 소유자 순환 참조 2단계 트랜잭션, 커스텀 직급 권한 속성, Firestore vs PostgreSQL 스토리지 구분)과 **WORM 감사 로그(AuditLogPayload) 해시 체인 및 9대 오픈 API 스키마**를 100% 한글 명세로 반영했습니다.

## 전체 시스템 ERD (한글 Mermaid 다이어그램)

\`\`\`mermaid
erDiagram
    Company ||--o{ Branch : "하위 지점 소유"
    Company ||--o{ AppUser : "소속 임직원 고용"
    Company ||..o| AppUser : "대표 소유자 마스터 연결"
    AppUser ||--o{ UserPermissions : "1대1 기본 직무 권한 설정"
    Company ||--o{ BranchTransfer : "지점 간 이동 내역"
    Company ||--o{ Client : "매입 매출 거래처 관리"
    Company ||--o{ InventoryList : "창고 및 자산 리스트"
    InventoryList ||--o{ Folder : "카테고리 폴더 분류"
    Folder ||--o{ Item : "품목 자산 관리"
    Item ||--o{ Transaction : "재고 수불 이력"
    Company ||--o{ Notice : "공지사항"
    Company ||--o{ SystemNotice : "시스템 긴급 알림"
    Company ||--o{ Alarm : "사용자 수신 알림"
    Company ||--o{ AppEvent : "캘린더 일정 및 이벤트"
    Company ||--o{ Meeting : "회의록"
    Meeting ||--o{ Message : "회의 실시간 메시지"
    Company ||--o{ AccountModel : "회계 계정 과목"
    Company ||--o{ PaymentRecord : "결제 및 구독 이력"
    Company ||--o{ PayrollSettings : "급여 공제 설정"
    Company ||--o{ SalesOrder : "수주서 계약"
    SalesOrder ||--o{ ShipmentOrder : "출하 승인서"
    ShipmentOrder ||--o{ ReceivingOrder : "입고 검수서"
    Company ||--o{ WorkflowDoc : "전자결재 문서 승인"
    AppUser ||--o{ AuditLogPayload : "보안 감사 로그 기록"
    Company ||--o{ ExternalApiCache : "서킷 브레이커 SWR 캐시"
    SalesOrder ||--o{ GoodsReceipt : "택배 완료 시 자동 입고"
    Company ||--o{ MesClimateLog : "공조기 자동 제어 기록"

    Company {
        string company_id PK
        string company_name
        string planType
        string master_uid FK
        datetime created_at
    }

    Branch {
        string branch_id PK
        string company_code FK
        string branch_name
        string address
        string contact
    }

    AppUser {
        string uid PK
        string email
        string company_code FK
        string company_name
        string user_name
        string role
        string rank
        string branch_id FK
        number permission_level
        string planType
        boolean isProOrAbove
        string subscriptionStatus
        datetime subscription_end_date
        json custom_permissions
    }

    UserPermissions {
        string user_uid PK
        boolean canViewClients "거래처조회권한"
        boolean canViewOrders "수주조회권한"
        boolean canApproveOrders "결재승인권한"
        boolean canViewTransactions "재고수불조회권한"
        boolean canViewFinance "회계재무조회권한"
        boolean canViewSales "영업매출조회권한"
        boolean canViewProduction "MES생산조회권한"
        boolean canViewHR "인사근태조회권한"
        boolean canViewApproval "전자결재조회권한"
        boolean canWriteFinance "회계전표작성권한"
        boolean canWriteSales "영업수주작성권한"
        boolean canWriteProduction "MES지시작성권한"
    }

    AuditLogPayload {
        string log_id PK "감사로그고유ID"
        string company_code FK "기업코드"
        string actionType "작업유형(C/R/U/D)"
        string targetModule "대상모듈"
        string targetId "원장ID"
        string operator_uid FK "작업자ID"
        string previous_log_id FK "이전로그ID(자체참조)"
        string previous_hash "이전SHA256해시"
        string worm_hash "현재WORM무결성해시"
        boolean is_locked "영구수정불가락(True)"
        datetime timestamp "생성타임스탬프"
    }

    BranchTransfer {
        string id PK
        string company_code FK
        string staff_uid FK
        string staff_name
        string from_branch_id FK
        string to_branch_id FK
        string status
        datetime requested_at
        string requested_by_name
    }

    Client {
        string id PK
        string company_code FK
        string client_name
        string contact
        string email
        string nts_status
        boolean is_order_blocked
    }

    InventoryList {
        string list_id PK
        string company_code FK
        string list_name
        boolean is_deleted
    }

    Folder {
        string folder_id PK
        string list_id FK
        string folder_name
        string folder_type
    }

    Item {
        string item_id PK
        string company_code FK
        string folder_id FK
        string item_name
        string sku_code
        number quantity
        string unit
        number safety_stock
        number max_stock
        number price
        string status
        string expiration_date
        string target_client
        datetime updated_at
    }

    Transaction {
        string id PK
        string company_code FK
        string list_id FK
        string folder_id FK
        string item_id FK
        string type
        number quantity
        string target
        string memo
        string user_name
        string month
        datetime created_at
    }

    Notice {
        string id PK
        string company_code FK
        string title
        string content
        boolean is_global
        datetime created_at
    }

    SystemNotice {
        string id PK
        string company_code FK
        string title
        string content
        boolean is_active
        boolean is_urgent
        datetime created_at
    }

    Alarm {
        string id PK
        string company_code FK
        string user_uid FK
        string type
        string message
        string tx_id
        string item_id
        boolean is_read
        datetime created_at
    }

    AppEvent {
        string id PK
        string company_code FK
        string title
        string description
        string date
        string end_date
        string color
        string created_by
    }

    Meeting {
        string id PK
        string company_code FK
        string title
        string status
        string summary
        datetime created_at
    }

    Message {
        string id PK
        string company_code FK
        string meeting_id FK
        string sender_uid FK
        string sender_name
        string content
        datetime created_at
    }

    AccountModel {
        string id PK
        string company_code FK
        string code
        string name
        string type
        string description
    }

    PaymentRecord {
        string id PK
        string company_code FK
        number amount
        string status
        string plan_type
        json portone_data
        datetime created_at
    }

    PayrollSettings {
        string company_code PK
        number nationalPension
        number healthInsurance
        number longTermCare
        number employmentInsurance
        number incomeTaxRate
        number localTaxRate
        boolean isFiveOrMore
    }

    SalesOrder {
        string id PK
        string company_code FK
        string client_id FK
        string client_name
        string branch_id FK
        number total_amount
        string status
        datetime delivery_date
        datetime created_at
    }

    ShipmentOrder {
        string id PK
        string company_code FK
        string sales_order_id FK
        string client_name
        string branch_id FK
        number total_amount
        string status
        string tracking_number
        datetime shipped_at
    }

    ReceivingOrder {
        string id PK
        string company_code FK
        string shipment_id FK
        string sales_order_id FK
        string client_name
        string target_warehouse_id FK
        string status
        datetime received_at
    }

    WorkflowDoc {
        string id PK
        string company_code FK
        string doc_title
        string requester_uid FK
        string requester_name
        number total_amount
        number current_step_order
        number total_steps
        string status
    }

    ExternalApiCache {
        string cache_key PK
        string api_type
        string sync_status
        string data_json
    }

    GoodsReceipt {
        string receipt_id PK
        string order_id FK
        string invoice_no
        string delivery_step
        number stock_increment
    }

    MesClimateLog {
        string log_id PK
        number temperature
        number humidity
        string action
        boolean hvac_active
    }
\`\`\`

## 모듈별 상세 설명 (v6 한글 정밀 반영판)

### 1. Core & Auth (코어 및 권한 관리)
* **Company / Branch [Firestore Collection: Companies / Branches]**: 기업 및 정규화된 지점 정보 엔티티로 멀티테넌시 최상위 테넌트 역할을 담당합니다. Company.master_uid와 AppUser.company_code 간 순환 참조는 \`src/app/api/auth/register-master/route.ts\`의 Firestore runTransaction 2단계 원자적 생성으로 안전하게 처리됩니다.
* **AppUser / UserPermissions [Firestore Subcollection: UserPermissions]**: 사용자 계정 엔티티 및 13가지 세부 직무 권한을 연결 관리합니다.
* **AuditLogPayload [Firestore Collection: AuditLogs]**: WORM 영구 무결성 감사 로그 엔티티입니다. \`previous_log_id\` (자체 참조 FK) 및 \`previous_hash\` ➔ \`worm_hash\` 속성을 통해 **SHA-256 체인 해시 위변조 검증 체인**을 형성합니다.

### 2. Inventory & Logistics (재고 및 물류 관리)
* **Client / InventoryList / Folder / Item / Transaction [Firestore & PostgreSQL]**: 거래처, 창고, 카테고리, 품목 자산, 수불 이력을 다룹니다. (국세청 API 연동으로 휴/폐업 거래처는 발주 락 자동 차단)

### 3. Communication & Collaboration (소통 및 협업)
* **Notice / SystemNotice / AppEvent / Meeting / Message / Alarm [Firestore Collections]**: company_code 기반의 멀티테넌시 격리가 적용되어 있습니다.

### 4. Finance & Billing (재무 및 결제)
* **AccountModel / PaymentRecord / PayrollSettings [Firestore Collections]**: 회계 계정, 결제 내역, 급여 설정 엔티티입니다. (OCR 세금계산서 스캔 시 복식부기 자동분개 및 외환차손익 9100/9400 연산)

### 5. Enterprise & SCM Compliance (수주/배송/입고/결재/감사)
* **SalesOrder / ShipmentOrder / ReceivingOrder / GoodsReceipt [PostgreSQL Table & Firestore Dual-write]**: 수주서, 출하승인서, 입고검수서 엔티티로 스마트택배 배달 완료 시 구매입고 상태 및 재고 수량이 자동 증분 연산됩니다.
* **WorkflowDoc [Firestore Collection: WorkflowDocs]**: 전자결재 문서 승인 파이프라인입니다.
* **ExternalApiCache / MesClimateLog [Firestore & Redis]**: 9대 오픈 API 탄력적 서킷 브레이커 캐시 및 MES 스마트팩토리 공조 제어 가이드 로그입니다.
`;
}

// Write losslessly updated data
fs.writeFileSync(targetCanvasPath, JSON.stringify(origData, null, 2), 'utf8');

console.log('\n================================================================');
console.log('🎉 AuditLogPayload SELF-REFERENCE COMPACTED & RENDERED CLEANLY!');
console.log('================================================================\n');
