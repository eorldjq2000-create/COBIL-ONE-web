const today = new Date();
const buildMonthStr = (offset: number) => {
  const d = new Date(today.getFullYear(), today.getMonth() - offset, 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
};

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
