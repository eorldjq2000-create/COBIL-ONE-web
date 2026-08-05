const fs = require('fs');
const canvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';
const canvasData = JSON.parse(fs.readFileSync(canvasPath, 'utf8'));

// 1. Node 4 (3df86a8731f0ab86 - ERD) 최신화: ShipmentOrder, ReceivingOrder, WorkflowDoc, AuditLogPayload 엔티티 추가
const nodeErdIndex = canvasData.nodes.findIndex(n => n.id === '3df86a8731f0ab86');
if (nodeErdIndex !== -1) {
  let erdText = canvasData.nodes[nodeErdIndex].text;

  if (!erdText.includes('ShipmentOrder')) {
    erdText = erdText.replace(
      'Transaction }|--|| AppUser : "performs"',
      `Transaction }|--|| AppUser : "performs"
    ShipmentOrder ||--o{ ShipmentItem : "contains"
    ShipmentOrder ||--|| ReceivingOrder : "triggers"
    WorkflowDoc ||--o{ ApprovalStep : "has steps"
    AppUser ||--o{ AuditLogPayload : "operates"`
    );

    erdText = erdText.replace(
      '%% --- 4. Finance & Billing ---',
      `%% --- 5. Enterprise & SCM Compliance ---
    ShipmentOrder {
        string id PK
        string company_code FK
        string sales_order_id FK
        string client_name
        string branch_id
        number total_amount
        string status "PENDING, SHIPPED, RECEIVED, CANCELLED"
        string tracking_number
        datetime shipped_at
    }

    ReceivingOrder {
        string id PK
        string company_code FK
        string shipment_id FK
        string sales_order_id FK
        string client_name
        string target_warehouse_id
        string status "IN_INSPECTION, COMPLETED, REJECTED"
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
        string status "IN_PROGRESS, COMPLETED, REJECTED"
    }

    AuditLogPayload {
        string log_id PK
        string actionType "CREATE, UPDATE, DELETE, APPROVAL, LOGIN"
        string targetModule
        string targetId
        string operator_uid FK
        string previous_hash
        string worm_hash "SHA-256 Checksum"
        boolean is_locked "WORM Flag"
        datetime timestamp
    }

    %% --- 4. Finance & Billing ---`
    );

    canvasData.nodes[nodeErdIndex].text = erdText;
  }
}

// 2. Node 6 (fd1b5983a6518664 - 기술노트 지식 지도 및 예외 처리 흐름도) 최신화: 엔터프라이즈 트랜잭션 및 보안 무결성 예외 경로 추가
const nodeTechIndex = canvasData.nodes.findIndex(n => n.id === 'fd1b5983a6518664');
if (nodeTechIndex !== -1) {
  let techText = canvasData.nodes[nodeTechIndex].text;

  if (!techText.includes('WORM_Audit')) {
    techText = techText.replace(
      'ROOT --> M5["[5] 네트워크 & 아키텍처 & 클라우드"]:::menu',
      'ROOT --> M5["[5] 네트워크 & 아키텍처 & 클라우드"]:::menu\n    ROOT --> M7["[7] 엔터프라이즈 트랜잭션 및 보안 무결성"]:::menu'
    );

    techText = techText.replace(
      'ERR6_2 -->|"성공 (동일 지점 및 정상 권한)"| DB6_2[("데이터 열람 승인")]:::db',
      `ERR6_2 -->|"성공 (동일 지점 및 정상 권한)"| DB6_2[("데이터 열람 승인")]:::db

    %% ====================================================
    %% [7] 엔터프라이즈 트랜잭션 및 보안 무결성 예외 처리
    M7 --> A7_1["🔘 1-클릭 출하 승인 (Sales ➔ Shipment ➔ Receiving)"]:::action
    A7_1 --> API7_1["파이어스토어 원자적 트랜잭션 (/api/logistics/shipments)"]:::api
    API7_1 -->|"(체크) 수주 상태가 CONFIRMED 가 아님"| ERR7_1["⛔ [오류] 400 Bad Request 비정상 출하 차단"]:::err
    API7_1 -->|"성공 (원자적 출하 전환)"| DB7_1[("수주/출하/입고 릴레이 원장 일괄 반영")]:::db

    M7 --> A7_2["🔘 N-Level BOM 수직 전개 (MRP II Explosion)"]:::action
    A7_2 --> API7_2["MRP II 전개 엔진 (/api/mrp/explode)"]:::api
    API7_2 -->|"(체크) Max Depth > 10 또는 순환 참조"| ERR7_2["⛔ [오류] 무한 재귀 및 Circular Ref 차단"]:::err
    API7_2 -->|"성공 (Net Requirement 산출)"| DB7_2[("부족 자재 자동 PO 상신")]:::db

    M7 --> A7_3["🔘 CUD 데이터 조작 및 결재 트랜잭션 적재"]:::action
    A7_3 --> API7_3["WORM 무결성 감사 API (/api/audit/worm)"]:::api
    API7_3 -->|"SHA-256 체인 해시 결합"| DB7_3[("WORM_Audit_Logs (is_locked: true) 영구 적재")]:::db`
    );

    canvasData.nodes[nodeTechIndex].text = techText;
  }
}

fs.writeFileSync(canvasPath, JSON.stringify(canvasData, null, '\t'), 'utf8');
console.log('Successfully updated ERD Node 4 and Tech Note Node 6 in 마인드맵.canvas!');
