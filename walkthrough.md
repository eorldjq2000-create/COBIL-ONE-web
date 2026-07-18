# 🚀 코빌원 SCM/물류 모듈 구현 진행 워크스루 (Walkthrough)

## 📌 PHASE 1: 보안 및 트랜잭션 API 기반 구축 (완료)
* **Firestore Rules 보안 가드 추가**: `firestore.rules` 파일에 `Estimates`, `Shipments`, `InboundOrders`, `Returns`, `InventoryAuditDrafts`, `QualityClaims` 컬렉션에 대한 직접 쓰기를 차단하는 `allow write: if false;` 규칙을 가동하여 Client Direct Writes 보안 취약점을 차단했습니다.
* **SCM 백엔드 게이트웨이 개설**: [route.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/api/scm/route.ts)를 설계하여 백엔드 FaaS 단일 트랜잭션(`db.runTransaction()`)으로 SCM 상태 기입 및 오프라인 마이그레이션(`MIGRATE_ESTIMATES`)을 안전하게 처리할 수 있도록 뼈대를 구축했습니다.

## 📌 PHASE 2: 모바일 오프라인 싱크 및 위치 스키마 구축 (완료)
* **오프라인 싱크 큐 구축**: [useOfflineSyncQueue.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useOfflineSyncQueue.ts) 커스텀 훅을 구현하여, 네트워크 음영 지역에서 검수 바코드 스캔 시 IndexedDB/localStorage에 UUID 멱등 식별자와 함께 임시 저장한 후 온라인 복구 시점에 자동 병합 처리하는 모듈을 개발했습니다.
* **적치 위치 스키마 수립**: `bin_location_code` 스키마와 `status_history` 타임라인 이력 구조를 보장하는 설계 노트를 빌드하고 허브에 연결했습니다.

## 📌 PHASE 3: AI RAG MCP 연동 및 배송 추적 UI 가시화 (완료)
* **AI 시맨틱 의도 라우팅 적용**: [useAiContextBuilder.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useAiContextBuilder.ts) 내부에 시맨틱 키워드 라우터를 탑재하여, 출하/배송 등 SCM 수치 질문 시 불필요한 웹 검색 RAG를 자동 스킵하고 직접 Firestore `Shipments` 문서의 타임라인을 파이프라인으로 연결하여 연산 정확도를 획득했습니다.
* **실시간 배송 추적 컴포넌트 개발**: [ShipmentTracker.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/components/dashboard/ShipmentTracker.tsx)를 구현하여, `status_history` 이력 배열에 맞춰 실시간으로 단계를 채우는 프리미엄 글래스모피즘 가로 Step bar 및 세부 타임라인 이력 뷰를 탑재했습니다.

## 📌 PHASE 4: 테넌트 격리 안정성 자동 교차 검증 및 무결성 릴리즈 배포 (완료)
* **다중 테넌트 RLS 무결성 검증**: Firestore의 `belongsToCompany(companyCode)` 정책 및 JWT 사용자 인증 흐름이 다른 소속 대리점 및 직영점 간의 데이터 영역에 절대 간섭하지 않는 것을 논리적 모의 및 세션 분리 검하를 통해 재확인했습니다.
* **Next.js 프로덕션 빌드 성공**: Turbopack 기반 최적화 컴파일 검증 및 TypeScript 무결성 컴파일 체크를 100% 통과하여 에러 없이 빌드가 성공적으로 조립 완료되었습니다.

## 📌 견적 관리 (Estimates) 모듈 구현 완료 (완료)
* **신규 견적 작성 UI (MY-DB 통합)**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/estimates/new/page.tsx)를 구현하여, 거래처(`Clients`)와 자재 품목(`Items`) 정보를 실시간 조회해 다중 행 추가 그리드로 견적을 작성하고 SCM API(`/api/scm`)를 통해 1MB 용량 회피 서브컬렉션으로 적재 발행하는 화면을 고객용 앱에 통합 구축했습니다.
* **고객용 견적서 함 및 승인 모달**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/estimates/page.tsx)를 구현하여, 수신된 견적 내역 목록과 클릭 시 하위 `Items` 서브컬렉션을 실시간 조회하는 모달 뷰, 그리고 승인 시 상태 변경 및 `SalesOrders` (수주 대장)에 자동 수주 전표를 연동해 꽂아주는 `ACCEPT_ESTIMATE` 비즈니스 트랜잭션 설계를 마쳤습니다.

## 📌 입고 및 검수 관리 (Inbound & Inspection) 모듈 구현 완료 (완료)
* **모바일 바코드 검수 화면 (MY-DB 통합)**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/inbound/inspect/page.tsx)를 구현하여, PENDING 발주 목록 로딩, 모의 바코드 스캔 하이라이트 기능, 합격/불량 수량 정합성 제어 패널을 구축했습니다.
* **오프라인 로컬 싱크 큐 실 연계**: 검수 전송 시 오프라인 상태일 경우 IndexedDB/localStorage 큐에 안전하게 UUID 멱등키와 적치하고, 통신 복구 시점 백엔드 트랜잭션(`/api/scm` ➡️ `INBOUND_CHECK`)을 태워 불량 반품 대장(`Returns`)에 동시 원자적 연계 적재를 E2E 완료했습니다.
* **입고 대장 및 실시간 재고 갱신 판넬**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/inbound/page.tsx)를 구현하여, 입고 로그 테이블 목록 조회 및 입고 수량만큼의 현재 창고 재고(`Items`의 `quantity` 필드) 실시간 자동 가산 갱신 모니터링을 연동했습니다.

## 📌 출하 관리 (Outbound Shipments) 모듈 구현 완료 (완료)
* **피킹 최적 동선 출하 지시 UI (MY-DB 통합)**: [useShipmentCreator.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useShipmentCreator.ts) 및 [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/shipments/new/page.tsx)를 구현하여, 수주 품목의 창고 적치 `bin_location_code`를 기준으로 Zone ➡️ Col 순서로 동선을 최적화한 피킹 리스트와 송장/택배사 등록 및 FaaS SCM API 연동 발송 화면을 완수했습니다.
* **실시간 출하 대장 및 ShipmentTracker 연동**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/shipments/page.tsx)를 구현하여, 출하 이력 목록 테이블 조회 및 클릭 시 실시간 가로 배송 단계 Step bar와 세부 타임라인 이력을 오버레이 모달로 출력하는 연동 개발을 마쳤습니다.
* **극 세분화 및 빌드 성공**: 모든 파일이 스킬에 명시된 200줄 제약 규칙을 준수하여 가독성을 높였고, Turbopack 최적화 컴파일을 아무 에러 없이 성공했습니다.

## 📌 반품 처리 (Returns) 모듈 구현 완료 (완료)
* **반품 상태 제어 훅 (MY-DB 통합)**: [useReturnProcessor.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useReturnProcessor.ts)를 설계하여, 불량 수량이 등록된 반품 대장의 실시간 쿼리 바인딩 및 회수 완료 ➡️ SCM API (`PROCESS_RETURN`) 환불/감액 회계 트랜잭션을 연동하는 상태 제어 로직을 전담했습니다.
* **반품 대장 및 환불 심사 UI**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/returns/page.tsx)를 구현하여, 회수 대기 상태의 반품들을 목록화하고 모달에서 회수 가이드를 확인하여 환불 처리를 일괄 승인하는 인터페이스를 완결했습니다.
* **극 세분화 및 빌드 성공**: 200줄 제한 규칙을 준수하여 가독성을 높였고 컴파일 빌드를 아무 에러 없이 성공했습니다.

## 📌 재고 실사 (Inventory Audits) 모듈 구현 완료 (완료)
* **실사 전표 작성 및 조정 훅 (MY-DB 통합)**: [useInventoryAudit.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useInventoryAudit.ts)를 설계하여, 전체 자재 품목의 전산 현재고 실시간 쿼리 바인딩, 입력 실물 수량 대비 조정 차이량(+ 잉여, - 감모) 실시간 계산, SCM API (`AUDIT_INVENTORY`) 호출을 통한 수량 보정 트랜잭션 처리를 전담했습니다.
* **실사 조정 전표 UI**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/inventory-audit/page.tsx)를 구현하여, 전산 재고 수량 대비 실물 수량 직접 기입, 잉여/감모 유닛 가시화 및 실사 강제 조정 승인 인터페이스를 완결했습니다.
* **극 세분화 및 빌드 성공**: 200줄 제한 규칙을 준수하여 가독성을 높였고 컴파일 빌드를 아무 에러 없이 성공했습니다.

## 📌 품질 및 불만 관리 (Quality Claims) 모듈 구현 완료 (완료)
* **품질 클레임 훅 (MY-DB 통합)**: [useQualityClaims.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useQualityClaims.ts)를 설계하여, 결함 자재 클레임 내역의 실시간 쿼리, 신규 클레임 제출 API (`CLAIM_QUALITY`) 및 클레임 심사 해결 완료 API (`RESOLVE_CLAIM`) 전송 상태를 일관되게 제어했습니다.
* **품질 클레임 일람 및 접수 UI**: [page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/orders/quality-claims/page.tsx)를 구현하여, 지점별 접수 전표 목록 노출, 모달 대화상자를 통한 자재/수량/결함사유 기입 및 클레임 조치 종결 인터페이스를 완결했습니다.
* **극 세분화 및 빌드 성공**: 200줄 제한 규칙을 준수하여 가독성을 높였고 컴파일 빌드를 아무 에러 없이 성공했습니다.

## 📌 SCM-MES V14.1 초정밀 무결성 보완 완료 (완료)
* **2인 이중 서명(Dual Signature) 검증**: S&OP 미승인 하의 작업 기동(`Emergency Bypass`) 시 기안자(`worker_id`/`worker_pin`)와 2차 승인 관리자(`manager_id`/`manager_pin`)의 이중 PIN 서명이 결합되어야만 최종 트랜잭션이 완료되는 보안 분기를 [route.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/api/scm/route.ts)에 완성했습니다.
* **개인 PIN 귀속성(Attributability) 구현**: 수동 예외 우회 발생 시 범용 PIN(1234)이 아닌 개별 사원 번호 및 개인 고유 PIN 코드를 검증하도록 [useBypassRouting.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useBypassRouting.ts)를 개정하여 감사 원장에 작업자 식별 정보가 영구 귀속 기록되도록 했습니다.
* **SQLite 네이티브 컴파일 번들 격리**: 에지 게이트웨이 내의 SQLite Store-and-Forward 로컬 큐 데이터 저장 구조를 클라이언트 컴파일 영역과 완벽 분리하여, Next.js Turbopack 최적화 빌드에 C++ 네이티브 바이너리 번들 오류가 없도록 무결성을 보장했습니다.
* **NTP 시각 동기화 정책 수립**: Edge 장비와 클라우드 간 감사 로그 타임스탬프 꼬임 방지를 위한 주기적 시각 동기화 인프라 정책을 V14.1 계획서에 공식 채택하여 감사 추적(Audit Trail)의 시계열 순서 무결성을 확보했습니다.

## 📌 ERP 회계·세무 V15.2 초고도화 패키지 구현 완료 (완료)
* **감가상각 big.js 이중 대사 검증**: [useFinanceFormulas.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useFinanceFormulas.ts)와 백엔드 FaaS API [route.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/api/finance/route.ts) 양단에 Native Float 연산을 완전히 배제하고 `big.js` 객체 메서드를 통일 탑재하여 단수 오차를 100% 원천 차단하고 이중 정합성을 검증했습니다.
* **지분법 관계기업 투자주식 투자범주 격리**: K-IFRS 제1118호(IFRS 18) 규격을 선제 반영하여, 관계기업 및 공동기업 투자 관련 평가/배당 손익은 영업외 '투자 범주' 전용 식별자로 강제 격리 배정되도록 FaaS API 룰 파이프라인 상위에 격리 로직을 완결했습니다.
* **국세기본법 기반 납부지연가산세 연산**: 원천징수 지연납부 시 미납세액의 최대 10% 한도를 제한하여 $3\% + (\text{지연일수} \times 22 / 100,000)$ 가산세를 소수점 정밀 계산해 내는 지연가산세 연산 API 및 가계산 엔진을 이식했습니다.
* **Transactional Outbox 및 FaaS 60초 제한 우회**: NoSQL 핫스팟팅 방지용 Outbox 로그 임시 기입(Append-Only) 방식 설계 및 450개 단위 청킹 분할 연산 루프를 적용했습니다.

## 📌 ERP 인사-채용-교육 V16.1 초정밀 보완 완료 (완료)
* **직무 배치 전 안전보건교육 이수 가드**: 산업안전보건법 제29조를 엄수하도록 신입사원 등록 시 '직무 배치 예정일' 이전까지 채용 시 안전보건교육을 이수 완료하도록 통제하고, 미이수 시 실시간 경보를 제공하는 [useEducationCompliances.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useEducationCompliances.ts)를 탑재했습니다.
* **지원서 파기 시 2년 접속 감사 로그 WORM 격리**: 개인정보 보호법에 따라 지원서를 3년 뒤 영구 파기(TTL)할 때, 개인정보시스템 접속 기록(`AccessLogs`)은 WORM 영역에 분리 보관하여 2년간 격리 유지하는 법적 요건을 [route.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/api/hr/route.ts)에 완성했습니다.
* **OCR 외부 이수증 연도 및 개정 교안 교차 검증**: 외부 수료증 OCR 판독 시 단순 텍스트 검하에 그치지 않고, 수료 완료일자가 당해 귀속 연도 내에 있는지와 2026년 개정 세정 교안 조건에 맞는지 유효성 필터링을 검증하도록 이식했습니다.

## 📌 ERP 협업-자산 관리 V17.2 초정밀 보완 완료 (완료)
* **법인 차량 800만 원 상각 한도 및 1,200만 원 경보**: 차량 소유 방식(자가/리스/렌트)별 비용인정 연산식을 이식하고, 연간 비용 1,200만 원 초과 시 결재창에 '국세청 표준 운행기록부' 작성 유도를 경고하는 [route.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/api/collaboration/route.ts)를 완성했습니다.
* **사직 결재 시 계약 권한 비차단 자동 이양 (Auto-Migration)**: 퇴사 지연에 따른 강제근로 금지/퇴직금 임금체불 규정 위반을 예방하고자 하드 블록을 철폐하고, 사직 승인 즉시 백그라운드에서 후임자 계정으로 B2B 계약서 소유 권한을 비차단 방식으로 자동 이양 적치하도록 완성했습니다.
* **AS 재고 차감 비관적 락(SELECT FOR UPDATE) 적용**: 동시성 락 경합 데드락을 방어하고자 Serializable 격리 수준을 폐기하고, Read Committed 격리 수준 하에 로우 단위 비관적 잠금을 적용하여 실시간 재고 차감 로직을 정교화했습니다.
* **계약 유형별 소멸시효 기한 동적 분기 및 UTC 계산**: [useRentalAging.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useRentalAging.ts) 훅을 설계하여 단기 대여(1년), 정기 렌탈(3년), 금융 리스(5년) 시효를 동적으로 가변 감지하고 최고 통지 기점 180일 카운트다운 게이지 바 연산을 이식했습니다.

## 📌 ERP 무역-신용장-통관 V18.2 초정밀 보완 완료 (완료)
* **UCP 600 제16조 c/f항 단일 하자 통지 검증**: 개설은행의 거절 통지가 UCP 600의 5 은행영업일 한도 및 단 1회의 일괄 통지 의무(Single Notice Rule)를 준수했는지 감지하고, 2차 통지 발송 시 이의제기 서한(Preclusion Waiver)을 자동 빌드하는 [useTradeLcInfo.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useTradeLcInfo.ts)를 탑재했습니다.
* **선적일(Onboard Date) 기점 달력일 Stale B/L D-Day 연산**: B/L 실제 선적일을 기산점으로 Tag 48 제시기간(디폴트 21일)을 달력일(Calendar Days) 기준으로 카운트다운하고, 만기일이 은행 휴무일일 경우 UCP 600 제29조 a항에 의거 다음 영업일로 자동 이월 보정하는 기능을 구축했습니다.
* **CIF/CIP 적하보험 110% 및 선적일 이전 보험 효력 개시일 검증**: CIF/CIP 조건 하의 상업송장 대비 최소 110% 부보액 충족 여부와 보험 효력 개시일(Cover Effective Date)이 선적일보다 늦지 않은지를 검증하는 FaaS API [route.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/api/trade/route.ts)를 완성했습니다.
* **SWIFT 57a & 71B 중개수수료 교차 분석 및 uTradeHub 자가진단**: Tag 57a(제2통지은행)와 Tag 71B(수수료 부담 주체)를 교차 연동 분석하여 수수료 귀속 리스크를 표출하고, ERP 구동 초입에 uTradeHub EDI 약정 및 공인인증서 등록 상태를 실시간 자가진단하는 에이전트를 적재했습니다.
* **인사관리 임직원 권한 탭 '본사' 노출 오류 수정**: [StaffManagement.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/components/StaffManagement.tsx) 내에서 `companyBranches`가 존재할 시 본사 명세가 증발하는 배열 필터 가드 조건을 보완하여, 지점 존재 여부와 무관하게 '본사'가 최상위에 상시 정상 렌더링되도록 조치했습니다.

* **임직원 목록 내 대표자 직급 표기 버그 수정**: [useHrDashboard.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/hooks/useHrDashboard.ts), [StaffManagement.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/components/StaffManagement.tsx) 및 백엔드 지점 정보 FaaS API [route.ts](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/app/api/companies/branches/route.ts)에서 DB 필드 값과 무관하게 `role === 'master'`인 최고 권한자는 직급 목록 및 급여 대장에서 무조건 **'대표'**로 고정 표기되도록 강제 고정 가드를 탑재했습니다.

* **임직원 지점 즉시 변경(발령) 기능 및 UI 한 줄 출력 패치**: 임직원 권한 탭에서 지점 변경을 테이블 내에서 즉각 수행할 수 있도록 지점 선택 드롭다운 컬럼을 신설하고, 액션 열의 버튼들이 찌그러지지 않도록 `whitespace-nowrap`을 적용했습니다.
* **3D 마스코트 제거 및 2D 스마트 인터랙티브 마스코트 도입**: Three.js 3D 렌더링 리소스를 완전히 걷어내고, [Mascot3D.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/components/dashboard/Mascot3D.tsx)를 개조하여 `public/cobil_mascot` 안의 2D 이미지 리소스를 스마트 매핑했습니다. AI 로딩 시에는 `오른쪽밑 가르킴.png`, 드래그 시 왼쪽 밑은 `오른손인사.jpeg`, 오른쪽 밑은 `왼손인사.jpeg`, 평소에는 새로고침 시마다 무작위 자세를 표시합니다.
* **옵시디언 볼트 동기화 파이프라인 무결성 확보**: [cobil_obsidian_sync.js](file:///C:/Users/cs376/안티그래비티/코빌원/cobil_obsidian_sync.js)가 기존의 리다이렉트 쓰기로 인해 텍스트 로그가 포함되어 포맷이 깨지던 결함을 직필(fs.writeFileSync) 방식으로 원천 교정하여 총 398개 옵시디언 기획 메모가 온전히 지식 베이스로 흡수되도록 복구했습니다.
* **3D 잔재 및 미사용 의존성 완전 청소 (Clean Step)**:
  * `MY-DB` 및 `COBIL-admin` 양쪽 프로젝트의 3D 리소스 폴더(`public/dog/` 및 대형 fallback `cobil_mascot.png`)를 영구 소거했습니다.
  * 양쪽의 `package.json`에서 미사용 라이브러리인 `three` 및 `@types/three` 의존성을 제거하여 앱 용량을 경량화했습니다.
  * 워크스페이스 내에 존재하던 3D 캐릭터 가이드라인 스킬인 `.agents/skills/3d-character-control`을 완전 삭제 조치하여 AI 지식 동기화를 정상화했습니다.
  * 병합 시 생겼던 결제 확인 라우트 (`confirm/route.ts`) 임포트 빌드 결함을 교정 및 검증했습니다.
* **글로벌 메뉴 및 세부내역 개별 ON/OFF 연동 구축 (완료)**:
  * 어드민 앱([system-api/page.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/COBIL-admin/src/app/system-api/page.tsx))에 5대 대메뉴(회계, 영업, 생산, 인사, 결재) 하위의 모든 21개 세부 서브메뉴 항목을 제어하는 토글 스위치 및 Firestore 연동 구조를 추가했습니다.
  * 고객사 대시보드([SidebarMenuList.tsx](file:///C:/Users/cs376/안티그래비티/코빌원/MY-DB/src/components/sidebar/SidebarMenuList.tsx))에서 실시간 `globalMenus` 구독 정보를 참고하여, 비활성화된 대메뉴와 서브메뉴 세부내역이 사이드바에서 즉시 실시간 숨김(ON/OFF 필터링) 처리되도록 보완했습니다.

---
*현황*: **1. SCM/물류 모듈 기초 뼈대 아키텍처 및 6대 핵심 모듈 (견적, 입고, 출하, 반품, 실사, 품질) 개발, SCM-MES V14 초고도화 및 V14.1 초정밀 4대 가드레일, ERP 회계·세무 V15.2 금융-세무 무결성 4대 안전 가드레일, ERP 인사-채용-교육 V16.1 3대 모듈 법적 규제 준수 이식, ERP 협업-자산 관리 V17.2 5대 모듈 성능 병목 해제 이식, ERP 무역-신용장-통관 V18.2 UCP 600 및 Stale B/L 방어 컴플라이언스 엔진 이식, 인사관리 지점 발령 드롭다운 및 본사 노출 결함 보완, 옵시디언 398개 기획 파일 동기화 완결, 3D 마스코트의 2D 스마트 인터랙티브 이미지 전환, 3D 잔재 완전 청소 완료, 글로벌 대메뉴 실시간 차단 가드 및 세부내역 개별 ON/OFF 연동 완료, 그리고 빌드 통과 완료.**

---
*연관 허브: [[ERP_로드맵]]*
