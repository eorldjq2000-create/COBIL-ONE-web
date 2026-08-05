const fs = require('fs');
const canvasPath = 'C:/Users/cs376/second-brain/마인드맵.canvas';
const canvasData = JSON.parse(fs.readFileSync(canvasPath, 'utf8'));

// 1. Node 6 (7864d9cd9e2b287a) 업데이트: [3] 생산/MRP II 및 [6] 다단계 결재/WORM 감사 로그 최신화
const node6Index = canvasData.nodes.findIndex(n => n.id === '7864d9cd9e2b287a');
if (node6Index !== -1) {
  let text = canvasData.nodes[node6Index].text;
  
  // 3공정/BOM 부분 최신화 (MRP II BOM 수직 전개 엔진)
  text = text.replace(
    'M3 --> A3_2["🔘 생산 완결 버튼 클릭"]:::action',
    'M3 --> A3_2["🔘 생산 완결 및 MRP II BOM 수직 전개 클릭"]:::action\n    A3_2 --> API3_2["MRP II BOM Explosion 엔진 (/api/mrp/explode)"]:::api\n    API3_2 -->|"(체크) Max Depth > 10 또는 순환 참조 감지"| ERR3_2["⛔ [오류] Circular Reference 차단 및 Max Depth 가드 발동"]:::err\n    API3_2 -->|"성공 (부족 자재 Net Requirement 산출)"| DB3_3[("자동 구매 발주 PO 상신 및 재고 릴레이")]:::db'
  );

  // 6번 전자결재 부분 최신화 (다단계 전결 파이프라인 & WORM 감사 로그)
  text = text.replace(
    'M6 --> A6_1["🔘 기안서 작성 (지점 맞춤 자동 세팅)"]:::action',
    'M6 --> A6_1["🔘 기안서 작성 및 금액별 다단계 결재 상신"]:::action\n    A6_1 --> API6_1["금액별 자동 전결 파이프라인 (useWorkflowEngine)"]:::api\n    API6_1 -->|"500만/3000만/1억 이상"| DB6_1[("팀장-부장-이사-대표이사 다단계 결재선 릴레이 시각화")]:::db\n    DB6_1 --> API6_3["WORM 감사 로그 적재 API (/api/audit/worm)"]:::api\n    API6_3 --> DB6_4[("SHA-256 체인 해시 영구 무결성 감사 로그 적재")]:::db'
  );

  canvasData.nodes[node6Index].text = text;
}

// 2. Node 7 (b9e296b688637edf) 최신화: 데이터 계보 캔버스 노드
const node7Index = canvasData.nodes.findIndex(n => n.id === 'b9e296b688637edf');
if (node7Index !== -1) {
  canvasData.nodes[node7Index].text = `# 🗺️ COBIL-ONE 데이터 계보(Lineage) & 엔터프라이즈 마인드맵 4대 최신화

## 1. 수주-출하-입고 1-클릭 물류 연동 계보
수주(SalesOrders) ➡️ 1-클릭 출하(Shipments) ➡️ 입고(Receiving) 원자적 Firestore 트랜잭션 릴레이

## 2. MRP II N-Level BOM 수직 전개 계보
목표 완제품 생산 ➡️ 1~N단계 하위 자재 ➡️ 현재 재고 대사 ➡️ 부족 자재(Net Requirement) ➡️ 자동 구매 발주(PO) 상신

## 3. 금액/직급 기반 다단계 전결 결재 계보
기안 문서 ➡️ 금액 판별(500만/3,000만/1억) ➡️ 팀장-부장-이사-대표이사 릴레이 승인 ➡️ WORM 감사 로그 박제

## 4. SHA-256 WORM 보안 무결성 감사 계보
모든 CUD 트랜잭션 ➡️ 이전 로그 SHA-256 체인 해시 결합 ➡️ 영구 수정/삭제 불가 WORM 감사 로그 아카이빙`;
}

fs.writeFileSync(canvasPath, JSON.stringify(canvasData, null, '\t'), 'utf8');
console.log('Successfully updated 마인드맵.canvas nodes!');
