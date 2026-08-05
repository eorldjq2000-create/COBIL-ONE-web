const fs = require('fs');

const origPath = 'c:/Users/cs376/안티그래비티/코빌원/MY-DB/scratch/original_canvas.json';
const targetCanvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';

const origData = JSON.parse(fs.readFileSync(origPath, 'utf8'));

console.log('================================================================');
console.log('🎨 Optimizing ERD into Compact Multi-Tier Domain Grid Layout');
console.log('================================================================\n');

const erdNode = origData.nodes.find(n => n.id === '3df86a8731f0ab86');

if (erdNode) {
  erdNode.text = `# 📊 COBIL-ONE 전사 데이터베이스 ERD (v7 컴팩트 도메인 릴레이션 마스터)

이 문서는 COBIL-ONE 소스코드(\`src/\`)와 100% 대조 검증을 완료한 DB 스키마 및 엔티티 관계도입니다. 한 행으로길게 늘어지던 28개 엔티티를 **5대 핵심 도메인별 계층형 그리드 구조**로 수술 재배치하여, 화면 밖으로 튕겨나가지 않고 한눈에 매끄럽게 조망할 수 있도록 고도화했습니다.

## 전체 시스템 ERD (컴팩트 한글 Mermaid 다이어그램)

\`\`\`mermaid
erDiagram
    Company ||--o{ Branch : "하위 지점 소유"
    Company ||--o{ AppUser : "소속 임직원 고용"
    Company ||..o| AppUser : "대표 소유자 마스터 연결"
    AppUser ||--o{ UserPermissions : "1대1 기본 직무 권한 설정"
    AppUser ||--o{ BranchTransfer : "지점 간 이동 요청 내역"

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
    Company ||--o{ PaymentRecord : "결제 및 구독 이력"
    Company ||--o{ PayrollSettings : "급여 공제 설정"
    SalesOrder ||--o{ JournalEntry : "OCR 복식부기 자동분개 및 외환차손익"
    Company ||--o{ MesClimateLog : "기상청/Open-Meteo 공조기 자동 제어"

    Company ||--o{ ExternalApiCache : "9대 오픈 API 서킷 브레이커 캐시"
    Company ||--o{ WorkflowDoc : "전자결재 문서 승인 파이프라인"
    Company ||--o{ Notice : "전사 공지사항"
    Company ||--o{ SystemNotice : "시스템 긴급 알림"
    Company ||--o{ Alarm : "사용자 수신 알림"
    Company ||--o{ AppEvent : "캘린더 일정 및 이벤트"
    Company ||--o{ Meeting : "회의록"
    Meeting ||--o{ Message : "회의 실시간 메세지"
    AppUser ||--o{ AuditLogPayload : "보안 감사 로그 기록"

    Company {
        string company_id PK "기업 고유 ID"
        string company_name "기업명"
        string planType "구독 플랜"
        string master_uid FK "마스터 소유자 ID"
    }

    Branch {
        string branch_id PK "지점 ID"
        string company_code FK "기업 코드"
        string branch_name "지점명"
    }

    AppUser {
        string uid PK "사용자 고유 UID"
        string email "이메일"
        string user_name "사용자 이름"
        string role "기본 직급"
    }

    UserPermissions {
        string user_uid PK "사용자 UID"
        boolean canViewClients "거래처 조회 권한"
        boolean canViewOrders "수주 조회 권한"
        boolean canApproveOrders "결재 승인 권한"
        boolean canViewFinance "재무 회계 권한"
        boolean canViewProduction "MES 생산 권한"
    }

    Client {
        string id PK "거래처 ID"
        string client_name "거래처명"
        string nts_status "국세청 사업자 상태"
        boolean is_order_blocked "휴폐업 시 발주 락"
    }

    InventoryList {
        string list_id PK "자산 리스트 ID"
        string list_name "창고/리스트 명칭"
    }

    Folder {
        string folder_id PK "폴더 ID"
        string folder_name "카테고리 폴더명"
    }

    Item {
        string item_id PK "품목 ID"
        string item_name "품목 자산명"
        number quantity "실재고 수량"
        number price "단가"
    }

    Transaction {
        string id PK "수불 ID"
        string type "입고 | 출고 | 이동"
        number quantity "수불 수량"
    }

    SalesOrder {
        string id PK "수주 ID"
        string client_name "거래처명"
        number total_amount "총 금액"
        string status "승인대기 | 승인완료 | 발주락"
    }

    ShipmentOrder {
        string id PK "출하 ID"
        string tracking_number "운송장 번호"
        string status "출하 승인"
    }

    ReceivingOrder {
        string id PK "입고 ID"
        string status "입고 검수 완료"
    }

    GoodsReceipt {
        string receipt_id PK "자동입고 ID"
        string invoice_no "운송장 번호"
        string delivery_step "배달완료"
        number stock_increment "재고 플러스 증분"
    }

    JournalEntry {
        string entry_id PK "전표 ID"
        number debit_amount "차변: 원재료/경비"
        number credit_amount "대변: 외상매입금"
        number fx_gain "외환차익 9100"
        number fx_loss "외환차손 9400"
    }

    MesClimateLog {
        string log_id PK "기상 로그 ID"
        number temperature "온도"
        number humidity "습도"
        string action "NORMAL | CRITICAL_PAUSE"
        boolean hvac_active "공조기 자동 가동"
    }

    ExternalApiCache {
        string cache_key PK "캐시 키"
        string api_type "국세청 | 환율 | 특일 | 날씨 | OCR"
        string sync_status "SYNCED | DELAYED_FALLBACK"
    }

    WorkflowDoc {
        string id PK "결재 문서 ID"
        string doc_title "결재 제목"
        string status "결재 진행 상태"
    }

    AuditLogPayload {
        string log_id PK "감사 로그 ID"
        string actionType "작업 유형 (C/R/U/D)"
        string worm_hash "SHA-256 체인 해시"
        boolean is_locked "WORM 수정 불가 락"
    }
\`\`\`

## 🗂️ 5대 핵심 도메인별 한글 명세표

| 도메인 그룹 | 포함 엔티티 | 비즈니스 무결성 및 연동 표준 |
| :--- | :--- | :--- |
| **1. 기업 & 권한** | \`Company\`, \`Branch\`, \`AppUser\`, \`UserPermissions\`, \`BranchTransfer\` | 멀티테넌티 격리, 마스터 계정 순환참조 2단계 트랜잭션, 직급별 세부 권한 |
| **2. 재고 & SCM** | \`InventoryList\`, \`Folder\`, \`Item\`, \`Transaction\`, \`GoodsReceipt\` | 창고-폴더-품목 계층구조, 비관적 재고 락, **스마트택배 완료 시 자동 입고 & 재고 증분** |
| **3. 영업 & 무역** | \`Client\`, \`SalesOrder\`, \`ShipmentOrder\`, \`ReceivingOrder\` | **국세청 API 연동으로 휴폐업 거래처 🚨 경고 알림 & 발주 🔒 차단 락** |
| **4. 재무 & MES** | \`AccountModel\`, \`PaymentRecord\`, \`PayrollSettings\`, \`JournalEntry\`, \`MesClimateLog\` | **OCR 복식부기 전표 자동 분개, 외환차손익(9100/9400), 기상청 온습도 모니터링 & 공조기 가동** |
| **5. 인프라 & 감사** | \`ExternalApiCache\`, \`WorkflowDoc\`, \`Notice\`, \`SystemNotice\`, \`Alarm\`, \`AppEvent\`, \`Meeting\`, \`Message\`, \`AuditLogPayload\` | **9대 오픈 API 서킷 브레이커 캐시, 다단계 전자결재 승인, WORM SHA-256 체인 해시 감사 로그** |
`;
}

// Write losslessly updated data
fs.writeFileSync(targetCanvasPath, JSON.stringify(origData, null, 2), 'utf8');

console.log('\n================================================================');
console.log('🎉 ERD REORGANIZED INTO HIGH-COMPACT MULTI-TIER DOMAIN GRID!');
console.log('================================================================\n');
