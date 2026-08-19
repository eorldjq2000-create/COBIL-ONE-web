# COBIL-ONE 영업·QC/QA 통합 모듈 — P0 갭 분석 및 실행 계획

> 원본 설계서: `cobil-one-sales-qms-design.md` (다운로드 폴더, 아직 저장소 미반영)
> 이 문서: 원본 설계서를 MY-DB 실제 코드와 대조해 확정한 P0 산출물. 2026-08-18 딥인터뷰 세션 결과.
> 상태: 계획 확정. **코드 변경 0건.** 착수는 아래 순서를 따른다.

---

## 0. 이 문서의 성격

원본 설계서는 "MY-DB가 신규 컬렉션 최상위+company_code 필드 방식일 것"이라는 가정 위에 작성됐다. 실제 코드를 grep으로 대조해보니 다수 지점에서 가정이 틀렸다 — 이미 존재하는 자산이 많고, 구조도 다르다. 이 문서는 그 갭을 표로 정리하고, 상충하는 모든 지점에서 사장님이 내린 결정을 기록한다.

---

## 1. 컬렉션 구조 — 원본과 반대로 확정

**결정**: 최상위 컬렉션+필드 방식(원본 §3.1) 대신, 기존 관행인 `Companies/{code}/하위컬렉션` 구조를 유지한다. 예외는 `submissions`(본사 이관) 하나뿐 — 두 조직이 동시에 봐야 하는 유일한 문서라 최상위+`counterpart_company_code`로 둔다.

**추가로 하위컬렉션화하기로 확정한 곳** (같은 논리: 여러 건이 시간순으로 쌓이고 항상 부모와 함께 조회됨):
- `sales_customers/{id}/activities` (상담·활동 타임라인)
- `sales_customers/{id}/consents` (동의 이력)
- `qms_inspection_results/{id}/defects` (불량 상세, 원본이 이미 top-level로 뒀던 걸 하위컬렉션으로 전환)
- `qms_ncrs/{id}/dispositions` (원본 §4.1 그대로)
- `qms_integration_batches/{id}/rows` (원본 §4.1 그대로)
- `InventoryLots/{lot_id}/holds` (신규 — 아래 5장 참조)
- `sales_installations/{id}/visits` (설치 방문·재방문 이력 — 예정일/실제일/결과/사유가 매번 다르게 반복됨)
- `qms_capas/{id}/verifications` (CAPA 효과검증 이력 — 한 번에 안 끝나고 여러 차례 재검증되는 경우가 흔함)

**하위컬렉션으로 만들지 않기로 한 곳(이력처럼 보이지만 감사로그가 이미 커버)**: 리드 배정·재배정 이력, 영업기회 단계변경 이력, 계약 변경 이력 — WORM 감사로그의 `before`/`after`가 이미 담당. `qms_defect_taxonomy`는 `parent_id` 참조 트리가 맞는 패턴이라 하위컬렉션 대상 아님. `qms_inspection_plans` 버전 이력은 검사결과마다 `plan_snapshot`을 통째로 복사 저장하기로 확정(§2.3)했으므로 그 자체가 이력 역할을 해 중복.

---

## 2. 기존 자산 재사용 표 (신규 구축 아님)

| 원본이 신규로 요구한 것 | 실제 발견 | 결정 |
|---|---|---|
| `audit_logs` 컬렉션 | `/api/audit/worm` + `logWORMEvent` — WORM 해시 기반, 이미 원본 요구수준 이상 | 그대로 재사용, 신규 안 만듦 |
| 권한 문자열 모델(`domain:resource:action`) | `serverPermissions.ts` — 직급(rank)+부서 매트릭스+개인오버라이드 | 기존 방식으로 통일, 원본 모델 폐기 |
| 첨부 압축 로직 | `ocrCompressor.ts`의 `compressOcrImage`(1920px, quality 0.85) | 그대로 재사용 |
| 조직 계층(본사-중계센터-대리점) | `/api/companies/branches` 지점개설 API | 계층 구조 확장 기반으로 재사용 |
| `plant_code`(공장) | `Department.branch` 필드 | 동일 개념으로 통일, `branch`를 `plant_code`로 그대로 사용 |
| `owner_dept_id` | `Department.id` | 그대로 참조 |
| 데이터범위 `TEAM`(§6.4) | `Department.member_uids` | 그대로 사용 |
| `sales_quotes` | `orders/estimates`의 `Estimates` 컬렉션 (작성/상세/품목테이블 완성) | 신규 안 만듦. `version`/`locked_at`/`expires_at` 필드만 추가 확장 |
| `qms_lots` | `src/lib/scm/lotTracker.ts`의 `InventoryLots` — 원본 §2.3 요구사항과 거의 동일하게 이미 구현(트랜잭션 기반 quality_status 변경, FIFO 선점) | 확장해서 재사용. **단, 코드 어디서도 import 안 됨 — 완전히 고립된 죽은 코드**라 실사용 데이터 없음. 마이그레이션 부담 0 |
| 승인 워크플로(D-04 QUALITY_DIRECTOR 승인, submissions 이관 승인) | `approval/enterprise`의 `approval_line` 결재선 엔진 — 기안·휴가신청서 등에 이미 사용 중인 다단계 전자결재 | 원본 §16이 "1차엔 전자결재 안 만들고 상태전이+감사이력으로 대체"라고 했지만, 이미 있으므로 재사용. `assertTransition`은 상태값 검증만 담당하고, 실제 승인 행위는 기존 `approval_line` 엔진이 처리 → 결재완료 이벤트를 상태전이엔진이 수신하는 구조 |

---

## 3. 이름/영역 충돌 해소

| 충돌 | 원인 | 결정 |
|---|---|---|
| "영업(Sales)" | 기존 `/sales` = 매출주문·수금·배송·결재(`SalesOrdersFrame` 등). 원본의 "영업" = CRM 파이프라인(리드~계약) | 새 라우트 안 만듦. 기존 `/sales`(SalesClientWrapper의 slug 체계) 안에 CRM을 하위탭으로 통합 |
| 품질(QMS) 도메인 분산 | `production/qc`(생산검사), `orders/inbound/inspect`(입고검사), `orders/quality-claims`(클레임), `orders/returns`(반품) — 4곳에 이미 흩어져 있음 | 4곳 모두 `qms_*`로 통합. 각 order-flow 화면은 qms_* 조회/생성만 호출하는 얇은 레이어로 재작성. **명시 결정(2026-08-18)**: `orders/inbound/inspect`가 갖고 있던 오프라인 동기화 큐(`useOfflineSyncQueue`)는 QMS 통합 시 이관하지 않는다 — 품질 판정 업무는 사무실에서 이뤄져 오프라인 지원이 불필요하다는 사장님 판단. 조용히 빠지는 게 아니라 의도적으로 뺀다는 걸 기록해둠 |
| `ProductionOrders/{id}/QCRecords` | 간단한 합격/불합격 기록만 존재 | `qms_inspection_results`가 완전 대체. QCRecords는 폐기(마이그레이션 필요, 8장 참조) |

---

## 4. D-01~D-11 미결 확정 결과

| ID | 결정 |
|---|---|
| D-01 | 외부 ERP 아님. MY-DB 자체 `Companies/{code}/Items`(생산), `ProductionOrders`, `Lists/{whId}/Items`(창고)가 실제 스키마. 단 이 셋의 품목코드 필드명이 갈라져 있음 → 9장 별도 트랙 |
| D-02 | 검사표·불량코드 체계 없음. **신규 제작 필요, P3 착수 직전 QA와 별도 세션** (오늘 범위 아님) |
| D-03 | 전 품목 LOT 추적 적용 |
| D-04 | QA_MANAGER 기본 승인, 처분수량 50개 초과 또는 영향LOT 30% 초과 시 QUALITY_DIRECTOR 승인 추가 (업계 공개표준 아닌 제안값, 실측 후 조정). 승인 행위 자체는 기존 `approval_line` 엔진 재사용 |
| D-05 | 이미지·문서만 허용(동영상 제외), 기존 `compressOcrImage` 재사용 |
| D-06 | 지점개설 기능(`/api/companies/branches`)이 확장 기반. 별도 신규 설계 불필요 |
| D-07 | 종료 처리 (현재 Firebase 아키텍처로 고정, 별도 결정 불필요) |
| D-08 | 평면 아님. 본사-중계센터-대리점 **계층 구조**로 설계 |
| D-09 | Excel 배치 전용 아님. **감사로그 기반 범용 되돌리기 패턴**을 P1 공통기반에 포함, 여러 모듈 재사용 |
| D-10 | 리드 최초응답 24h(영업일, 업계 앵커 근거 있음) / 후속연락 72h / 이관보완 5영업일 / 설치확정 계약후 7일 (뒤 세 값은 제안, 표준 아님) |
| D-11 | 개인정보보호법 법정 기준 그대로(5년 보관, 휴면 분리보관). **정정(2026-08-18, `korean-privacy-terms` 참조 대조)**: 원본 §10.2의 "5년 경과 시 삭제 안 하고 archived 표시" 방침은 **일반 업무데이터에만 적용**한다. `sales_customers`의 전화번호·이메일 등 개인정보 필드는 보유기간(5년) 경과 시 archived가 아니라 **실제 파기 또는 익명화**로 간다(법령근거 있는 경우만 예외적 분리보관). "업무데이터 물리삭제 금지" 전역 규칙은 비-PII 필드에만 적용됨을 명시 |

---

## 5. LOT/보류 모델 상세 확정

`InventoryLots` 문서 자체의 `quality_status`/`hold_reason` 필드 방식 대신 `InventoryLots/{lot_id}/holds` 하위컬렉션을 신설한다.

**이유**: 한 LOT에 NCR 여러 건이 동시에 걸리거나(예: 100개 중 30개는 NCR-A로, 20개는 NCR-B로), 부분 수량만 해제되는 경우를 필드 하나로는 표현할 수 없다. `lotTracker.ts`가 실사용처 0건이라 마이그레이션 비용 없이 지금 바로잡을 수 있다.

**주의**: 하위컬렉션 전환으로 "부모 문서를 거쳐야만 접근 가능"하다는 안전장치가, 가로 조회(전체 보류 현황 등)가 필요해지는 순간 collection group 쿼리로 깨질 수 있다. 다만 대시보드·집계는 9장 원칙대로 `qms_aggregates`가 전담하므로 실질적 영향은 낮다.

---

## 6. 재고/생산 모듈과의 실제 연동 상태 — 중요 발견

`lotTracker.ts`의 함수(`applyQualityHold`, `createInventoryLot`, `getFifoLotCandidateTransaction`)는 코드베이스 전체에서 **어디서도 import되지 않는다.** 창고 화면(`components/warehouse/**`)도 LOT/quality_status를 전혀 참조하지 않는다.

**의미**: QMS가 LOT 격리를 판정해도, 지금 상태로는 창고 재고 화면에 그 결과가 전혀 반영되지 않는다. LOT 격리가 실제로 동작하려면 QMS 모듈만 만드는 게 아니라 **창고 재고 조회/입출고 로직도 LOT 인식하도록 같이 개조**해야 한다. 이건 QMS 착수 범위에 포함해서 계획한다(9장 순서 참조).

---

## 7. 품목코드 필드명 불일치 — 별도 트랙으로 분리, 전체 계획에는 포함

`item_code`/`sku_code`/`matCode`가 61개 파일에 걸쳐 혼재한다. 핵심 원인:
- `Companies/{code}/Items/{matCode}` — 생산/MRP 품목 마스터 (문서ID=품목코드)
- `Companies/{code}/Lists/{whId}/Items/{자동ID}` — 창고별 재고 기록, `sku_code` 필드로 품목 참조

이 둘은 원래부터 서로 다른 컬렉션 경로였다 (매핑 문제가 아니라 애초에 다른 시스템). 사장님 판단: "전체적으로 계획 세우고 하나씩 하면 된다" — **오늘 계획에 포함하되, QMS 착수와 분리된 별도 작업 항목(P1.5)으로 순서를 매긴다.** 61개 파일 전수 리네이밍은 QMS 설계 범위를 벗어나는 별도 프로젝트다.

---

## 8. 미해결 열린 질문 (착수 전 별도 세션 필요)

1. **D-02**: 검사표·불량코드 체계 신규 제작 — QA 도메인 지식 필요, P3 착수 직전
2. **QCRecords → qms_inspection_results 마이그레이션**: 과거 판정 이력을 이관할지, 시점 기준으로 끊고 새 이력만 쌓을지 결정 필요
3. **전송요구권(개인정보보호법 §35조의2, 2025.3.13 시행)**: 고객 본인이 자기 정보를 타 사업자로 전송 요구하는 기능이 설계서에 없음. 관리자용 내보내기(§4.3)와는 별개 기능. 착수 전 법무 확인 필요
4. **자동화된 결정 대응권(§37조의2)**: `sales_opportunities.win_probability` 등 개인 대상 자동 점수가 "개인에 중대한 영향"에 해당하는지 법무 판단 필요. 해당 시 설명요구·거부권 UI와 처리방침 문구 추가
5. **회사별 결재양식 대응 OCR 고도화**: 지금 OCR(`useJournalOcr.ts`)은 이미지만 받고 Upstage로 바로 보냄. 회사마다 다른 결재·전표 양식에 맞춘 고도화 시점에 `references/pdf-inspector`(MIT, Rust 기반 PDF 텍스트/스캔 판별+로컬 추출) 적용 검토. 텍스트 PDF는 로컬에서 무료 처리, 스캔본만 유료 OCR로 보내 AI 코인 비용 절감. **지금은 설치·연결 안 함** — 실제 PDF 업로드 기능이 생기는 시점에 착수(죽은 의존성 방지)
6. **기존 고객 마이그레이션/롤아웃 계획 — 불필요, 종결.** 아직 실사용 고객 없이 개발 중이라 소급 반영·온보딩 전환 계획 자체가 무의미. 나중에 실고객이 생기면 그때 별도 논의
7. **`references/` 외부 저장소 버전 관리 — 지금은 정책 불필요.** strix/pdf-inspector/Cap/MoneyPrinterTurbo/korean-privacy-terms 전부 아직 코드에 연결 안 된 참고용 클론이라 버전 고정 안 함. 실제로 `npm install`해서 앱에 채택하는 시점에 `package.json`/lockfile로 자연히 버전 고정됨 — 그전까지는 최신 상태 유지가 오히려 낫다(참고할 때 최신 기능 반영)
8. **Firestore rules/인덱스 실제 작성 — 아직 "필요하다"는 메모뿐, 실작업 목록 없음.** P1 착수 전 별도 세션에서 신규 컬렉션(`sales_leads`, `sales_customers`+하위컬렉션 2개, `sales_opportunities`, `sales_contracts`, `sales_installations`+`visits`, `sales_tasks`, `submissions`, `qms_defect_taxonomy`, `qms_inspection_plans`, `qms_inspection_orders`, `qms_inspection_results`+`defects`, `qms_ncrs`+`dispositions`, `qms_capas`+`verifications`, `qms_integration_batches`+`rows`, `InventoryLots`+`holds`) 하나하나에 대해 rules 작성 + 인덱스 목록 확정 필요
9. **QMS/CRM 전문용어 4개국어(한/영/일/중) 번역 용어집 필요.** "불량", "부적합(NCR)", "시정조치(CAPA)", "특채", "재검사" 등 일반 번역기로 부정확할 수 있는 품질관리 전문용어부터 정리 후 §12.2 i18n 키 체계에 반영. P2/P3 착수 전 별도 세션
10. **관측성(모니터링) 계획**: `sendSecurityAlert()`(Discord/Slack IDS)가 `proxy.ts`의 의심 요청 패턴 탐지에만 연결돼 있고, `api-auth.ts`/Firestore/Google API 인프라 에러 경로엔 전혀 연결 안 됨 — 확인 결과 오늘(2026-08-18) 할당량 초과 사고 때도 알림이 안 울렸을 것. P1에서 `api-auth.ts` 에러 구분(9.0장, 인프라성 에러 503 분리) 작업할 때, 그 인프라성 에러 분기에 `sendSecurityAlert()` 호출을 같이 추가해서 "보안 침입 탐지"뿐 아니라 "인프라 장애 탐지"로 범위를 넓힌다. 별도 신규 시스템 구축 아님 — 기존 웹훅 재사용

---

## 9.0 P1 착수 전 선행 조건 (2026-08-18 Vercel 로그·콘솔에서 발견, 오늘 계획의 전제가 흔들리는 실제 장애)

1. **`Items` collectionGroup 인덱스 누락으로 대시보드 500.** `useDashboardInventorySignals.ts`, `ShortsContent.tsx`(2곳), `AiAnomalyGuardCard.tsx`가 `collectionGroup(db, "Items")`로 `company_code` 필터 가로조회 중인데 복합 인덱스가 없음. **오늘 확정한 신규 하위컬렉션(activities/consents/defects/holds/visits/verifications) 전부 같은 사고를 반복할 수 있다는 실증 사례** — P1에서 `firestore.indexes.json`에 이 Items 건과 신규 하위컬렉션 인덱스를 같이 등록
2. **`/api/companies/branches` 500.** D-06/D-08(조직계층) 확장 기반으로 쓰기로 한 API가 지금 불안정. `RESOURCE_EXHAUSTED: Quota exceeded`(Google API 할당량 초과)가 원인으로 의심됨 — `verifyUser()`(`api-auth.ts`)와 세션쿠키 생성(`auth.service.ts`)이 모든 에러를 뭉뚱그려 401/500으로 반환하는 탓에 실제 원인이 로그에 "인증 에러"로 위장되고 있었음
3. **`approval` 모듈 503.** D-04(NCR 승인)·submissions(이관 승인) 재사용 대상인 결재엔진이 지금 서비스 불가 상태

세 건 다 오늘 계획의 코드가 아니라 기존 코드 버그다. **P1 착수 전에 먼저 조사·안정화 필요** — 특히 1번은 근본원인(Google API 할당량 초과)이 해소되지 않으면 세 곳 모두 재발 가능성 높음.

## 9. 착수 순서 (원본 §14를 이 세션 발견사항으로 재편)

| 단계 | 범위 | 비고 |
|---|---|---|
| **P1. 공통기반** | 채번(doc_counters) 신규, 상태전이엔진(assertTransition) 신규(상태값 검증만 담당), 조직계층 확장(지점개설 API 기반), 범용 되돌리기 패턴(감사로그 기반), 기존 `approval_line` 결재엔진과 상태전이엔진 연결(결재완료 이벤트 수신), **테스트용 격리 테넌트/시딩 계정 프로비저닝 체계**(`inventory.spec.ts` skip 원인 해소, 13장 참조) | 채번·상태전이만 진짜 신규, 나머지는 기존 확장 |
| **P1.5. 품목코드 통합** | `matCode`/`sku_code` 불일치 해소 — 매핑 테이블 우선, 전면 리네이밍은 후순위 | QMS와 독립적으로 진행 가능. 순서상 P1과 병행 가능 |
| **P2. 영업 1단계** | `/sales` 하위탭으로 CRM(리드·고객·상담·기회·계약초안) 추가, `sales_customers/{id}/activities`·`/consents` 하위컬렉션 | Estimates 확장은 이 단계에서 |
| **P3. 품질 0~1단계** | `qms_*` 컬렉션 신설, `production/qc`·`orders/inbound/inspect`·`orders/quality-claims`·`orders/returns` 4개 화면 재작성, `InventoryLots`+`holds` 확장, **창고 재고 화면 LOT 인식 개조(6장)** | D-02(검사표·불량코드) 선행 필요 |
| **P4. 통합 검수** | 라우트 전수 표, 조직 필터 전수 표, QCRecords 마이그레이션 실행 | |
| **P5. 확장** | 이관·승인(submissions), 설치전환, FMEA, SPC 등 원본 §16 그대로 제외 | |

---

## 12. 개인정보처리방침 점검 (2026-08-18, `references/korean-privacy-terms` 대조)

- 원본 설계서 §10.2의 "5년 경과 시 archived 표시, 삭제 안 함"은 **개인정보 필드에는 적용 불가**로 정정(4장 D-11 참고). 회사 기존 처리방침 제4조가 이미 "보유기간 경과 시 지체없이 영구 파기, 법령 근거 있을 때만 별도 DB 분리보관"을 명문화하고 있어, 코드가 archived 방식으로 가면 자사 정책 문구 위반이 됨
- **재사용 확정**: `src/lib/compliance/`(`ValidationRegistry`+`ComplianceRule`, `/api/settings/compliance`로 실제 연결된 살아있는 엔진) — 고객 PII 보존기한(5년)을 `ComplianceRule`로 등록해 관리자가 실수로 초과 설정 못 하게 `HARD_BLOCK` 처리. 같은 패턴을 D-04(NCR 처분 임계값), D-10(SLA 시간) 같은 "회사설정값+법정/안전상한" 케이스에도 적용
- 처리방침에 실제로 빠진 것 2가지 확인, 초안 작성 완료(법무 검토 전 단계): 전송요구권(§35조의2, 2025.3.13 시행), 개인정보 유출 통지 절차(§34 강화 대비). 반영 여부는 사장님 승인 후 `PolicyModal.tsx:24-110`에 삽입
- COBIL-admin에는 자체 처리방침 없음 — MY-DB 것에 링크만 걸기로 확정(별도 문서 작성 안 함)

## 12.5 UI 공통 컴포넌트 방침 (2026-08-18 확정)

원본 설계서 §12는 "목록·상세 등 화면 공통요소는 새로 만들지 않고 공통 컴포넌트로 구현"을 요구하지만, 실제 코드는 화면마다 개별 테이블을 만드는 방식(`ItemDesktopTable.tsx`, `MasterItemTable.tsx` 등)이고 `components/common/`엔 설계서가 요구하는 수준(검색·고급필터·저장된보기·컬럼관리·일괄작업)의 공통 목록 컴포넌트가 없다. **결정**: 기존 관행(화면마다 개별 구현)을 따른다. 새 화면 몇 개만 위해 공통 컴포넌트를 새로 설계하지 않는다 — 일관성이 이 코드베이스의 원칙이므로 지금 방식을 그대로 따라간다.

## 13. 테스트 하네스 — 착수 전 반드시 확인 (2026-08-18, 옵시디언 `작업완료목록.md` 뒤늦게 확인해서 추가)

**놓쳤던 것**: 오늘 계획 세우기 전 second-brain을 제대로 안 읽어서, 이미 있던 테스트 인프라 상태를 몰랐다. 실제로 열어본 결과:

- `MY-DB/playwright.config.ts` — 정상 구성됨(baseURL, webServer 자동기동, chromium 프로젝트)
- `tests/e2e/auth.spec.ts` — 로그인폼 렌더링 스모크 테스트 1개, **실제로 동작함**
- `tests/e2e/inventory.spec.ts` — **`test.skip()`으로 막혀있는 빈 뼈대.** 주석에 이유가 그대로 적혀있음: "격리된 Firebase 테스트 테넌트 + 시딩된 권한계정 + 확실한 클린업이 없어서 CI 테스트 데이터 계약이 아직 준비 안 됨"

**의미**: QMS/CRM 신규 기능의 E2E 테스트(검사판정, NCR 처분, 리드전환 등)를 아무리 새로 짜도, `inventory.spec.ts`가 막힌 것과 똑같은 이유로 또 skip될 수밖에 없다. **테스트용 격리 테넌트/시딩 계정 프로비저닝 체계 자체를 P1 공통기반에 넣어야** 이 문제가 반복 안 된다 — QMS만의 문제가 아니라 이미 있던 미해결 인프라 부채.

**단위테스트(vitest) 쪽은 별개로 이미 규칙이 있음** (`AGENTS.md` 8번, 2026-08-18 추가): 비즈니스 로직 파일을 새로 만들 때마다 그 파일 테스트도 같이 작성, 특히 계산/검증 로직은 필수. P1에서 새로 만드는 다음 파일들은 이 규칙 적용 대상이라 테스트 동반 필수:
- `doc_counters` 채번 트랜잭션 (동시성 하에 중복 번호 안 나는지)
- `assertTransition` 상태전이엔진 (허용 안 된 전이 거부하는지)
- NCR 처분수량 검증 (`disposed_qty_total` 합 ≤ `affected_qty` 강제)
- `InventoryLots/{id}/holds` 트랜잭션 (부분해제 수량 계산)
- PII 보존기한 `ComplianceRule` (5년 초과 설정 시 HARD_BLOCK)

**착수 순서 갱신**: P1 범위에 "테스트 테넌트 프로비저닝 체계" 항목 추가 필요(9장 테이블에 반영 검토 대상).

## 10. 참조

- 원본 번역 설계서: `cobil-one-sales-qms-design.md` (다운로드 폴더 보관, 필요시 저장소 반영)
- 이 문서에서 언급한 실제 코드 위치: `src/services/sales-snapshot.service.ts`, `src/app/api/production/qc-judgment/route.ts`, `src/lib/scm/lotTracker.ts`, `src/utils/permissions/serverPermissions.ts`, `src/app/api/audit/worm/route.ts`, `src/utils/ocrCompressor.ts`, `src/app/api/companies/branches/`, `src/app/[lang]/sales/[[...slug]]/`, `src/app/[lang]/orders/estimates/`, `src/hooks/masterItems/masterItemsFetcher.ts`, `src/app/[lang]/approval/enterprise/`

## 11. 전체 모듈 점검 (백그라운드 서브에이전트 4개, 실제 코드 확인 완료)

이전 버전의 "전체 모듈 점검 완료"는 최상위 폴더명만 훑은 과장된 표현이었다. 이번엔 4개 조사를 병렬로 돌려 실제 파일을 읽고 확인했다.

### 11.1 재무·빌링 (`finance`, `billing`, `refund`)
- 채번 패턴 없음 — 저널 전표도 Firestore auto-ID뿐, 사람이 읽는 순번 없음. P1 `doc_counters` 신규 구축 판단 재확인
- **감사로그가 3갈래로 따로 놀고 있음**: `logAuditAction()`→`AuditLogs`, 예산체크→`BudgetAuditLogs`, `storageAndAudit.ts`→`AuditTrailLogs`(자체적으로 WORM 흉내만 냄). **실제 WORM 엔드포인트(`/api/audit/worm`)는 전혀 안 씀.** sales/QMS는 처음부터 진짜 WORM 엔드포인트로 통일해서 이 전철을 밟지 않는다
- **재사용 확정**: `Idempotency-Key` 헤더 + `Companies/{cc}/IdempotentKeys/{key}` + `runTransaction` 패턴(`journal-entries/route.ts`) — QMS/CRM 쓰기 API(NCR 생성, 검사결과 제출 등) 전부 이 패턴 그대로 채택
- 품목코드 충돌 없음 (재무는 품목을 안 다룸)
- 권한은 `checkWritePermission()` 그대로 사용 중 — 별도 경쟁 시스템 없음, 통일 결정에 재확인

### 11.2 인사·직원 (`hr`, `staff`, `register-staff`, `join-company`)
- `branch`=`plant_code` 재사용에 충돌 없음 재확인 (HR에 별도 "공장" 개념 없음)
- QA_MANAGER/QC_INSPECTOR 같은 직무형 역할이 기존 직급 체계엔 없음 — **직급(rank-weight)과는 별개 축**으로 QMS 역할을 새로 정의하되, 승인 게이트는 MBO 패턴처럼 "직급-weight 임계값 + `Department.member_uids`/`head_uid` 범위"로 판정 (별도 역할 enum 안 만듦)
- PII 마스킹: 기존엔 DB 필드 저장용 마스킹+해시 패턴이 없음(OCR 텍스트용 `maskPII()`만 있음) — §4.3 설계는 정말 신규, 베낄 기존 코드 없음. 단 "제한필드 전이 시에만 감사로그"(`staffUpdateExecutor.ts`) 패턴은 `pii.read`/`pii.export` 이벤트 트리거 방식으로 참고
- MBO 평가 결재(`mboSubmissionActions.ts`)가 `SELF_PENDING→MANAGER_PENDING→EXECUTIVE_PENDING→COMPLETED` 선형 상태기계 — NCR/CAPA `assertTransition` 설계 시 "현재상태 재검증 후 갱신, 단계별 행위자 권한체크" 패턴 참고. 단 MBO는 라우트마다 흩어진 인라인 가드라 원본 설계서(§5.1)의 "단일 파일 집중 선언" 방식과 다름 — **집중식으로 가는 기존 결정 유지**

### 11.3 생산 나머지·SCM·모바일
- `production/{mps,mrp,routing,shifts,equipment,shadow-tracker}` — 전부 순수 정적 UI, Firestore 접근 없음. 통합 대상 없음
- **LOT 이름 불일치가 하나 더 있었음**: `lot_id`(InventoryLots 내부 ID) vs `lot_number`(EDI856 외부 거래처 전달용 로트번호, `src/lib/scm/edi856.ts`) — 이건 철자 차이가 아니라 **내부ID와 외부추적번호라는 서로 다른 개념**이라 매핑 시 더 주의 필요. P1.5 범위에 추가
- 창고 컬렉션 실제 경로 재확인: `Companies/{code}/Inventory_Lists`(계획 문서의 "Lists"는 축약 표현, 실제와 일치 확인됨)
- **재사용 확정**: `MobileBarcodeScanner`/`useMobileBarcodeScanner` — 도메인 무관 범용 QR/바코드 스캐너. QMS 모바일 검사 화면에 그대로 재사용, 신규 스캐너 안 만듦

### 11.4 나머지 전체 (settings, dashboard, board, collaboration, meetings, support, ai-governance, analytics, apply, pending-approval, system-notices)
- **정정(2026-08-18, 재검토)**: "`SubscriptionGuard` 유니온 확장 불필요, QMS는 production/orders 게이트에 얹는다"는 결론을 뒤집는다. 사장님 판단: 품질(QMS)은 다룰 게 많아서 기존 모듈에 곁다리로 얹지 않고 **독립 모듈로 뺀다** — 원본 설계서 §8.2가 애초에 `QMS_DASHBOARD`를 1차 메뉴로 명시했던 것과도 일치. `SubscriptionGuard`의 `moduleId` 유니온에 `'qms'` 신규 추가, 별도 대시보드(`QMS_DASHBOARD`) 신설. **요금제(2026-08-18 확정)**: 유료. 가격 책정과 세부 서브메뉴 개별 ON/OFF는 COBIL-admin의 기존 방식(회계/영업/생산/인사/결재 5대 메뉴 21개 서브메뉴 토글 구조, `system-api/page.tsx`) 그대로 확장 — 새 과금·토글 메커니즘 안 만듦. CRM은 기존 결론(`sales` 게이트 하위탭) 유지 — 영업은 QMS만큼 안 갈라지므로
- "준비중" 상태 메뉴 등록 패턴은 기존에 없음 — 원본 §8 요구사항(1차 없는 메뉴는 라우트만 등록)은 새로 만들어야 함
- i18n은 기존 `useLanguage().t()` 관행으로 충분, 신규 인프라 불필요
- **정정(2026-08-18, 옵시디언 `작업완료목록.md` 뒤늦게 확인)**: "집계문서 선계산 패턴 기존 사례 없음"은 틀렸다. `sales-snapshot.service.ts`/`finance-snapshot.service.ts`/`production-snapshot.service.ts`/`hr-snapshot.service.ts`/전자결재 하이브리드리드까지 **5개 도메인에 이미 동일 패턴이 구축돼 있다**: 월간 CRON이 `merge:true`로 멱등 스냅샷 생성 + 프론트는 "스냅샷 N장 + 당월 실시간"만 결합해서 읽음(전수 풀스캔 금지) + 스냅샷 누락 시 과거 데이터 풀스캔 자가복구(Self-healing). `qms_aggregates`/`sales_aggregates`는 이 기존 `{domain}-snapshot.service.ts` 패턴을 그대로 베껴서 만든다 — 순수 신규 아님
- `board`(`Notices`)/`support`(`SupportTickets`)/`collaboration`/`meetings`/`ai-governance`/`analytics` — 실제 코드 확인 결과 sales_*/qms_*와 겹치는 컬렉션 없음 (이전 버전의 얕은 결론이 실제 코드로 재확인됨)
- `apply`(채용지원)·`pending-approval`(가입승인 단일 불리언 게이트)는 NCR/CAPA와 무관 — 결재엔진 재사용 대상은 여전히 `approval/enterprise`가 맞음
- 채번 패턴 전체 검색 결과 없음 — `doc_counters` 신규 구축 최종 확정

### 11.5 이번 조사로 추가된 결정 사항
- Idempotency-Key + IdempotentKeys 트랜잭션 패턴을 P1 공통기반 표준 쓰기 패턴으로 채택
- P1.5 품목/LOT 코드 통합 범위에 `lot_number`(EDI856) 추가
- 모바일 QMS 검사 화면은 기존 `MobileBarcodeScanner` 재사용
- 재무의 감사로그 3중 분열은 이번 계획 범위 밖이지만 별도로 플래그(아래 참고)
