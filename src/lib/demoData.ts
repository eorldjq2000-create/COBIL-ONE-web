import type { Item } from "@/hooks/mydb-dashboard/types";
import type { MonthlyMargin } from "@/hooks/finance/types";

// ============================================================
// 투자 발표용 데모 모드 상수 (demoData.ts)
// isDemoMode=true 일 때만 화면에 주입되며
// 실제 Firestore DB에는 절대 쓰지 않음.
// ============================================================

// ----------------------------------------------------------
// 1. 모바일 대시보드 카드 수치 (8대 모듈)
// ----------------------------------------------------------
export const DEMO_STATS: Record<string, string> = {
  finance:    "1,245,000,000 원",
  sales:      "24",
  warehouse:  "12",
  production: "98%",
  scm:        "4",
  hr:         "3",
  approval:   "7",
  collab:     "2",
};

// ----------------------------------------------------------
// 2. 창고 & 재고 — PC 재고 탭 데모 품목 5개
// ----------------------------------------------------------
export const DEMO_ITEMS: Item[] = [
  { item_id: "demo-001", list_id: "demo-list", folder_id: "", item_name: "탄소강 파이프 (50A)", sku_code: "DEMO-SKU-001", quantity: 500, unit: "EA", safety_stock: 100, status: "normal", updated_at: null },
  { item_id: "demo-002", list_id: "demo-list", folder_id: "", item_name: "안전보호장갑 (S형)", sku_code: "DEMO-SKU-002", quantity: 85, unit: "SET", safety_stock: 50, status: "low", updated_at: null },
  { item_id: "demo-003", list_id: "demo-list", folder_id: "", item_name: "알루미늄 합금 플레이트", sku_code: "DEMO-SKU-003", quantity: 1200, unit: "장", safety_stock: 200, status: "normal", updated_at: null },
  { item_id: "demo-004", list_id: "demo-list", folder_id: "", item_name: "스테인리스 볼트 M10", sku_code: "DEMO-SKU-004", quantity: 3800, unit: "개", safety_stock: 500, status: "normal", updated_at: null },
  { item_id: "demo-005", list_id: "demo-list", folder_id: "", item_name: "고분자 절연 테이프", sku_code: "DEMO-SKU-005", quantity: 42, unit: "롤", safety_stock: 30, status: "low", updated_at: null },
];

// ----------------------------------------------------------
// 3. 스마트 회계 & 자금 — 차트 + 요약 수치
// ----------------------------------------------------------
const today = new Date();
const buildMonthStr = (offset: number) => {
  const d = new Date(today.getFullYear(), today.getMonth() - offset, 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
};

export const DEMO_MARGIN_DATA: MonthlyMargin[] = [
  { monthStr: buildMonthStr(5), month: "5개월전", revenue: 680000000, cogs: 420000000, margin: 38.2 },
  { monthStr: buildMonthStr(4), month: "4개월전", revenue: 820000000, cogs: 510000000, margin: 37.8 },
  { monthStr: buildMonthStr(3), month: "3개월전", revenue: 950000000, cogs: 590000000, margin: 37.9 },
  { monthStr: buildMonthStr(2), month: "2개월전", revenue: 1050000000, cogs: 640000000, margin: 39.0 },
  { monthStr: buildMonthStr(1), month: "지난달", revenue: 1180000000, cogs: 700000000, margin: 40.7 },
  { monthStr: buildMonthStr(0), month: "이번달", revenue: 1245000000, cogs: 725000000, margin: 41.8 },
];
export const DEMO_ACCUM_REVENUE = 1245000000;
export const DEMO_EXPECTED_RECEIVABLES = 312000000;

export const DEMO_DAILY_TREND = [
  { day: "1일", revenue: 12000000, expense: 8000000 },
  { day: "5일", revenue: 28000000, expense: 15000000 },
  { day: "9일", revenue: 45000000, expense: 22000000 },
  { day: "13일", revenue: 61000000, expense: 33000000 },
  { day: "17일", revenue: 78000000, expense: 41000000 },
  { day: "21일", revenue: 95000000, expense: 52000000 },
  { day: "25일", revenue: 118000000, expense: 61000000 },
  { day: "오늘", revenue: 124500000, expense: 72500000 },
];

// ----------------------------------------------------------
// 4. 영업 & 구매 사이클 — 수주/발주 목록 5건
// ----------------------------------------------------------
export const DEMO_SALES_ORDERS = [
  { id: "demo-so-001", client: "(주)한국철강", title: "탄소강 파이프 납품 계약", amount: 48000000, type: "SALE", status: "진행중", branch_id: "본사", memo: "2분기 정기발주", created_at: { toMillis: () => Date.now() - 86400000 * 2 } },
  { id: "demo-so-002", client: "삼성중공업", title: "배관 부품 일괄 공급", amount: 125000000, type: "SALE", status: "완료", branch_id: "본사", memo: "선금 완납", created_at: { toMillis: () => Date.now() - 86400000 * 5 } },
  { id: "demo-so-003", client: "현대건설(주)", title: "현장 자재 긴급 발주", amount: 33500000, type: "PURCHASE", status: "대기중", branch_id: "본사", memo: "현장 팀장 확인 필요", created_at: { toMillis: () => Date.now() - 86400000 } },
  { id: "demo-so-004", client: "LG화학 울산공장", title: "특수 절연재 공급 계약", amount: 87000000, type: "SALE", status: "진행중", branch_id: "본사", memo: "단가 협의 완료", created_at: { toMillis: () => Date.now() - 86400000 * 10 } },
  { id: "demo-so-005", client: "(주)포스코건설", title: "연간 자재 공급 MOU", amount: 360000000, type: "SALE", status: "검토중", branch_id: "본사", memo: "법무팀 계약서 검토 중", created_at: { toMillis: () => Date.now() - 86400000 * 3 } },
];

export const DEMO_COLLECTIONS = [
  { id: "demo-col-001", client: "삼성중공업", amount: 125000000, date: buildMonthStr(0) + "-05", method: "통장입금", memo: "1차 수금 완료" },
  { id: "demo-col-002", client: "(주)한국철강", amount: 24000000, date: buildMonthStr(0) + "-12", method: "어음", memo: "선금 50%" },
];

// ----------------------------------------------------------
// 5. MES 생산 & BOM — BOM 3개, 생산지시 4건
// ----------------------------------------------------------
export const DEMO_BOMS = [
  {
    id: "demo-bom-001",
    product_name: "탄소강 조립 모듈 A",
    product_code: "MES-DEMO-001",
    unit: "SET",
    warehouse_ids: ["demo-list"],
    materials: [
      { name: "탄소강 파이프 (50A)", qty: 4, unit: "EA" },
      { name: "스테인리스 볼트 M10", qty: 16, unit: "개" },
      { name: "고분자 절연 테이프", qty: 1, unit: "롤" },
    ],
    created_at: { toMillis: () => Date.now() - 86400000 * 30 },
  },
  {
    id: "demo-bom-002",
    product_name: "안전 방호 키트 (S형)",
    product_code: "MES-DEMO-002",
    unit: "KIT",
    warehouse_ids: ["demo-list"],
    materials: [
      { name: "안전보호장갑 (S형)", qty: 2, unit: "SET" },
      { name: "알루미늄 합금 플레이트", qty: 1, unit: "장" },
    ],
    created_at: { toMillis: () => Date.now() - 86400000 * 15 },
  },
  {
    id: "demo-bom-003",
    product_name: "배관 절연 조립품 B",
    product_code: "MES-DEMO-003",
    unit: "EA",
    warehouse_ids: ["demo-list"],
    materials: [
      { name: "탄소강 파이프 (50A)", qty: 2, unit: "EA" },
      { name: "고분자 절연 테이프", qty: 3, unit: "롤" },
    ],
    created_at: { toMillis: () => Date.now() - 86400000 * 7 },
  },
];

export const DEMO_PRODUCTION_ORDERS = [
  { id: "demo-po-001", bom_id: "demo-bom-001", bom_name: "탄소강 조립 모듈 A", qty: 50, status: "생산중", progress: 72, planned_date: buildMonthStr(0) + "-20", warehouse_id: "demo-list", memo: "2분기 납품용" },
  { id: "demo-po-002", bom_id: "demo-bom-002", bom_name: "안전 방호 키트 (S형)", qty: 100, status: "완료", progress: 100, planned_date: buildMonthStr(0) + "-10", warehouse_id: "demo-list", memo: "현장 긴급 요청" },
  { id: "demo-po-003", bom_id: "demo-bom-003", bom_name: "배관 절연 조립품 B", qty: 30, status: "대기", progress: 0, planned_date: buildMonthStr(0) + "-25", warehouse_id: "demo-list", memo: "원자재 입고 후 착수" },
  { id: "demo-po-004", bom_id: "demo-bom-001", bom_name: "탄소강 조립 모듈 A", qty: 80, status: "생산중", progress: 45, planned_date: buildMonthStr(0) + "-28", warehouse_id: "demo-list", memo: "수출용 납품" },
];

// ----------------------------------------------------------
// 6. 인사 & 급여대장 — 직원 5명, 급여 5건
// ----------------------------------------------------------
export const DEMO_STAFF = [
  { id: "demo-staff-001", name: "김민준", rank: "부장", branch: "본사", role: "admin", email: "demo1@cobil.kr", phone: "010-1234-5678", join_date: "2020-03-02" },
  { id: "demo-staff-002", name: "이서연", rank: "과장", branch: "본사", role: "staff", email: "demo2@cobil.kr", phone: "010-2345-6789", join_date: "2021-07-15" },
  { id: "demo-staff-003", name: "박도윤", rank: "대리", branch: "부산지점", role: "staff", email: "demo3@cobil.kr", phone: "010-3456-7890", join_date: "2022-01-10" },
  { id: "demo-staff-004", name: "최지은", rank: "사원", branch: "본사", role: "staff", email: "demo4@cobil.kr", phone: "010-4567-8901", join_date: "2023-05-20" },
  { id: "demo-staff-005", name: "장현우", rank: "차장", branch: "본사", role: "admin", email: "demo5@cobil.kr", phone: "010-5678-9012", join_date: "2019-11-01" },
];

export const DEMO_PAYROLLS = [
  { id: "demo-pay-001", employee_name: "김민준", base_salary: 4500000, bonus: 500000, total: 5000000, month: buildMonthStr(0), status: "지급완료" },
  { id: "demo-pay-002", employee_name: "이서연", base_salary: 3800000, bonus: 200000, total: 4000000, month: buildMonthStr(0), status: "지급완료" },
  { id: "demo-pay-003", employee_name: "장현우", base_salary: 5200000, bonus: 800000, total: 6000000, month: buildMonthStr(0), status: "지급완료" },
  { id: "demo-pay-004", employee_name: "박도윤", base_salary: 3200000, bonus: 0, total: 3200000, month: buildMonthStr(0), status: "미지급" },
  { id: "demo-pay-005", employee_name: "최지은", base_salary: 2800000, bonus: 0, total: 2800000, month: buildMonthStr(0), status: "지급완료" },
];

// ----------------------------------------------------------
// 7. 스마트 결재 라인 — 결재 문서 5건
// ----------------------------------------------------------
import type { ApprovalDocItem } from "@/hooks/approval-dashboard/types";

export const DEMO_APPROVAL_DOCS: ApprovalDocItem[] = [
  { id: "demo-apv-001", title: "2분기 원자재 구매 기안서", doc_type: "purchase", requester_name: "이서연", drafter_name: "이서연", status: "PENDING", approval_line: [{ step: 1, name: "장현우", approver_name: "장현우", role: "차장", status: "PENDING" }], created_at: { toMillis: () => Date.now() - 86400000 } },
  { id: "demo-apv-002", title: "안전교육 이수 보고서", doc_type: "report", requester_name: "박도윤", drafter_name: "박도윤", status: "APPROVED", approval_line: [{ step: 1, name: "김민준", approver_name: "김민준", role: "부장", status: "APPROVED" }], created_at: { toMillis: () => Date.now() - 86400000 * 3 } },
  { id: "demo-apv-003", title: "신규 거래처 등록 요청", doc_type: "request", requester_name: "최지은", drafter_name: "최지은", status: "PENDING", approval_line: [{ step: 1, name: "이서연", approver_name: "이서연", role: "과장", status: "PENDING" }, { step: 2, name: "김민준", approver_name: "김민준", role: "부장", status: "PENDING" }], created_at: { toMillis: () => Date.now() - 3600000 * 2 } },
  { id: "demo-apv-004", title: "물류 차량 임차 계약 승인", doc_type: "contract", requester_name: "장현우", drafter_name: "장현우", status: "APPROVED", approval_line: [{ step: 1, name: "김민준", approver_name: "김민준", role: "부장", status: "APPROVED" }], created_at: { toMillis: () => Date.now() - 86400000 * 7 } },
  { id: "demo-apv-005", title: "긴급 설비 수리 지출 요청", doc_type: "expense", requester_name: "박도윤", drafter_name: "박도윤", status: "REJECTED", approval_line: [{ step: 1, name: "장현우", approver_name: "장현우", role: "차장", status: "REJECTED" }], created_at: { toMillis: () => Date.now() - 86400000 * 2 } },
];

// ----------------------------------------------------------
// 8. 협업 목록 & 지점 Task
// ----------------------------------------------------------
export const DEMO_BRANCHES = [
  { id: "본사", name: "본사" },
  { id: "부산지점", name: "부산지점" },
];

export const DEMO_TASKS = [
  { id: "demo-task-001", title: "2026 하반기 재고 실사 계획 수립", assignee: "김민준", status: "IN_PROGRESS", dueDate: buildMonthStr(0) + "-20", branch_id: "본사" },
  { id: "demo-task-002", title: "부산지점 창고 안전점검", assignee: "박도윤", status: "COMPLETED", dueDate: buildMonthStr(0) + "-05", branch_id: "부산지점" },
  { id: "demo-task-003", title: "전사 ERP 교육 자료 준비", assignee: "이서연", status: "IN_PROGRESS", dueDate: buildMonthStr(0) + "-25", branch_id: "공통" },
  { id: "demo-task-004", title: "본사 회의실 장비 점검", assignee: "최지은", status: "COMPLETED", dueDate: buildMonthStr(0) + "-08", branch_id: "본사" },
];

export function getDemoEvents(userName: string) {
  const m = buildMonthStr(0);
  return [
    { id: "demo-evt-001", title: "월간 전사 회의", description: "전 지점 온라인 화상회의", date: `${m}-10`, end_date: `${m}-10`, color: "blue", created_by: userName, uid: "demo-self", branch_id: "공통" },
    { id: "demo-evt-002", title: "거래처 미팅", description: "신규 거래처 상담", date: `${m}-15`, end_date: `${m}-15`, color: "purple", created_by: userName, uid: "demo-self" },
    { id: "demo-evt-003", title: "부산지점 재고 실사", description: "분기별 재고 실사", date: `${m}-22`, end_date: `${m}-23`, color: "orange", created_by: "박도윤", uid: "demo-staff-003", branch_id: "부산지점" },
    { id: "demo-evt-004", title: "본사 워크숍", description: "전사 워크숍", date: `${m}-28`, end_date: `${m}-28`, color: "green", created_by: "김민준", uid: "demo-staff-001", branch_id: "본사" },
  ];
}

export const DEMO_ACTIVITIES = [
  { id: "demo-act-001", type: "TASK_CREATED", actor_name: "김민준", target_title: "2026 하반기 재고 실사 계획 수립", created_at: new Date(Date.now() - 1000 * 60 * 15).toISOString() },
  { id: "demo-act-002", type: "TASK_COMPLETED", actor_name: "박도윤", target_title: "부산지점 창고 안전점검", created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString() },
  { id: "demo-act-003", type: "EVENT_CREATED", actor_name: "김민준", target_title: "월간 전사 회의", created_at: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString() },
  { id: "demo-act-004", type: "TASK_CREATED", actor_name: "이서연", target_title: "전사 ERP 교육 자료 준비", created_at: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString() },
];

// ----------------------------------------------------------
// 9. 스마트 CRM & B2B 영업 파이프라인 데모 데이터
// ----------------------------------------------------------
export const DEMO_CRM_LEADS = [
  { id: "demo-lead-001", lead_number: "LEAD-202608-00001", title: "반도체 장비 부품 정기 납품 문의", company_name: "(주)한양정밀", contact_name: "최영진 이사", contact_email: "yjchoi@hanyang.kr", contact_phone: "010-9876-5432", estimated_budget: 150000000, status: "NEW", created_at: new Date(Date.now() - 86400000 * 2).toISOString() },
  { id: "demo-lead-002", lead_number: "LEAD-202608-00002", title: "전기차 배터리 패키징 자재 견적 요청", company_name: "미래오토모티브", contact_name: "강민석 팀장", contact_email: "mskang@mirae-auto.com", contact_phone: "010-8765-4321", estimated_budget: 420000000, status: "QUALIFIED", created_at: new Date(Date.now() - 86400000 * 4).toISOString() },
  { id: "demo-lead-003", lead_number: "LEAD-202608-00003", title: "스마트 팩토리 센서 모듈 일괄 구매", company_name: "한국센서텍", contact_name: "오세훈 수석", contact_email: "shoh@k-sensor.co.kr", contact_phone: "010-7654-3210", estimated_budget: 85000000, status: "CONTACTED", created_at: new Date(Date.now() - 86400000 * 1).toISOString() },
];

export const DEMO_CRM_CUSTOMERS = [
  { id: "demo-cust-001", customer_number: "CUST-202608-00001", customer_name: "(주)한라정밀", business_number: "123-45-67890", ceo_name: "한정우", contact_person: "박수진 차장", email: "sales@halla-eng.com", phone: "031-234-5678", address: "경기도 평택시 산단로 123", credit_limit: 200000000, ar_balance: 45000000, grade: "VIP", created_at: new Date(Date.now() - 86400000 * 60).toISOString() },
  { id: "demo-cust-002", customer_number: "CUST-202608-00002", customer_name: "한국센서기술", business_number: "234-56-78901", ceo_name: "김진태", contact_person: "이승우 대리", email: "info@ksensor.co.kr", phone: "02-567-8901", address: "서울시 구로디지털로 32", credit_limit: 100000000, ar_balance: 12000000, grade: "GOLD", created_at: new Date(Date.now() - 86400000 * 45).toISOString() },
  { id: "demo-cust-003", customer_number: "CUST-202608-00003", customer_name: "미래오토모티브", business_number: "345-67-89012", ceo_name: "정재훈", contact_person: "임선영 과장", email: "sylim@mirae.com", phone: "052-789-0123", address: "울산시 북구 오토밸리로 77", credit_limit: 500000000, ar_balance: 180000000, grade: "VIP", created_at: new Date(Date.now() - 86400000 * 90).toISOString() },
];

export const DEMO_CRM_OPPORTUNITIES = [
  { id: "demo-opp-001", opp_number: "OPP-202608-00001", title: "평택 신공장 라인 부품 공급", customer_id: "demo-cust-001", customer_name: "(주)한라정밀", estimated_amount: 150000000, win_probability: 80, stage: "NEGOTIATION", expected_close_date: buildMonthStr(0) + "-28", owner_name: "김민준", created_at: new Date(Date.now() - 86400000 * 15).toISOString() },
  { id: "demo-opp-002", opp_number: "OPP-202608-00002", title: "2026 연간 정밀 제어기 공급 계약", customer_id: "demo-cust-002", customer_name: "한국센서기술", estimated_amount: 85000000, win_probability: 60, stage: "PROPOSAL", expected_close_date: buildMonthStr(1) + "-15", owner_name: "이서연", created_at: new Date(Date.now() - 86400000 * 10).toISOString() },
  { id: "demo-opp-003", opp_number: "OPP-202608-00003", title: "차세대 배터리 모듈 사출물 공급", customer_id: "demo-cust-003", customer_name: "미래오토모티브", estimated_amount: 320000000, win_probability: 95, stage: "WON", expected_close_date: buildMonthStr(0) + "-10", owner_name: "장현우", created_at: new Date(Date.now() - 86400000 * 30).toISOString() },
];

// ----------------------------------------------------------
// 10. 스마트 QMS 품질관리 데모 데이터
// ----------------------------------------------------------
export const DEMO_QMS_INSPECTIONS = [
  { id: "demo-insp-001", inspection_number: "INSP-202608-00001", inspection_type: "INCOMING", item: { matCode: "MAT-001", itemName: "탄소강 파이프 (50A)" }, lot: { lot_number: "LOT-202608-01" }, sample_size: 50, defect_count: 0, judgment: "PASS", status: "COMPLETED", inspector_name: "최지은", created_at: new Date(Date.now() - 86400000 * 3).toISOString() },
  { id: "demo-insp-002", inspection_number: "INSP-202608-00002", inspection_type: "IN_PROCESS", item: { matCode: "MAT-003", itemName: "알루미늄 합금 플레이트" }, lot: { lot_number: "LOT-202608-02" }, sample_size: 30, defect_count: 2, judgment: "FAIL", status: "NCR_TRIGGERED", inspector_name: "박도윤", created_at: new Date(Date.now() - 86400000 * 2).toISOString() },
  { id: "demo-insp-003", inspection_number: "INSP-202608-00003", inspection_type: "FINAL", item: { matCode: "MES-DEMO-001", itemName: "탄소강 조립 모듈 A" }, lot: { lot_number: "LOT-202608-03" }, sample_size: 80, defect_count: 0, judgment: "PASS", status: "COMPLETED", inspector_name: "최지은", created_at: new Date(Date.now() - 86400000 * 1).toISOString() },
];

export const DEMO_QMS_NCRS = [
  { id: "demo-ncr-001", ncr_number: "NCR-202608-00001", title: "알루미늄 플레이트 표면 평탄도 공차 초과", source: "PROCESS_DEFECT", item: { matCode: "MAT-003", itemName: "알루미늄 합금 플레이트" }, lot: { lot_number: "LOT-202608-02" }, affected_qty: 30, disposed_qty_total: 30, stage: "CLOSED", issuer_name: "박도윤", created_at: new Date(Date.now() - 86400000 * 2).toISOString() },
  { id: "demo-ncr-002", ncr_number: "NCR-202608-00002", title: "수입 고분자 테이프 접착력 기준 미달", source: "INCOMING_INSPECTION", item: { matCode: "MAT-005", itemName: "고분자 절연 테이프" }, lot: { lot_number: "LOT-202608-04" }, affected_qty: 100, disposed_qty_total: 0, stage: "UNDER_REVIEW", issuer_name: "최지은", created_at: new Date(Date.now() - 86400000 * 1).toISOString() },
];

export const DEMO_QMS_CAPAS = [
  { id: "demo-capa-001", capa_number: "CAPA-202608-00001", title: "금형 마모로 인한 플레이트 치수 불량 재발 방지", source: "NCR_ESCALATION", item_code: "MAT-003", item_name: "알루미늄 합금 플레이트", stage: "ACTION_PLANNING", effectiveness_verified: false, owner_name: "장현우", created_at: new Date(Date.now() - 86400000 * 5).toISOString() },
];

export const DEMO_QMS_COAS = [
  { id: "demo-coa-001", coa_number: "COA-202608-00001", inspection_number: "INSP-202608-00003", item: { matCode: "MES-DEMO-001", itemName: "탄소강 조립 모듈 A" }, lot: { lot_number: "LOT-202608-03" }, customer_name: "(주)한라정밀", final_judgment: "PASS", issuer_name: "김민준", issued_at: new Date().toISOString(), created_at: new Date().toISOString() },
];



