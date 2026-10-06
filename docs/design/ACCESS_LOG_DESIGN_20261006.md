# 개인정보 접속기록(고시 제8조) 최소 설계 — MY-DB

- 작성 2026-10-06, deep-reasoner(읽기 전용 조사). **코드 변경 없음.**
- 판정 기준: 2026-10-31 시행되는 고시 제8조①②③을 **실제 구현으로** 충족하고, Firestore Spark 무료 한도(쓰기 2만·읽기 5만·삭제 2만/일, **저장 1 GiB**) 안에서 돈다.
- `파일:줄`은 `A:/안티그래비티/코빌원/MY-DB/` 기준. 확인하지 못한 것은 **[추측]**으로 표시했다.

## 법령 근거 (MCP `get_admin_rule` 2100000281400, 고시 제2026-9호 원문 조회)

- 제2조제3호: 접속기록 = 식별자, 접속일시, 접속지 정보, 처리한 정보주체 정보, 수행업무.
- 제8조①: 접속한 자(정보주체 제외)의 기록 1년 이상. 2년 이상인 경우: 5만 명 이상 처리 시스템, 고유식별정보·민감정보 처리 시스템, 기간통신사업자.
- 제8조②: 접속기록과 **개인정보 다운로드 상황**의 점검 주기·방법·사후조치절차를 내부 관리계획으로 정하고 이행.
- 제8조③: 위·변조·도난·분실 방지 보관.
- 부칙 제2025-9호 제1조: 제8조①②는 발령(2025-10-31) 1년 후 시행, 즉 **2026-10-31**.
- 개인정보위 2014 의결 제18호(MCP `get_pipc_decision_text` 1009): 접속기록에는 "언제, 누가, 누구의 개인정보를, 어떻게"가 있어야 한다. 정보주체 식별정보 예로 고객명·관리번호, 업무 예로 조회·열람·출력을 든다.

## 0. 결론 한눈에

| # | 질문 | 결론 |
|---|---|---|
| 1 | 범위 | 개인정보 경로 **59개 라우트**(접두어 16개), 로그인, SDK 직접 조회 화면 6곳, 다운로드 9곳(서버 2·브라우저 7)을 기록한다. 전체 263개를 기록하는 안은 기각했다. 10개사 기준 쓰기 약 3,100건/일로 한도의 15%이고, 월말에는 30%다. |
| 2 | 지점 | `verifyTokenWithMfa` **한 곳**에 넣는다. 59개 라우트가 모두 이 함수를 지나는 것을 실측했다. 정보주체는 경로·쿼리·JSON 본문의 id 키 허용목록에서 뽑는다. 성공 여부는 법정 항목이 아니므로 남기지 않고, 인증·MFA 게이트 결과만 남긴다. |
| 3 | 저장 | 새 하위 컬렉션 `Companies/{cc}/AccessLogs/{KST날짜}_{uid}`를 쓴다. 문서 하나가 한 사람의 하루이고, 이벤트는 배열 원소로 건별로 남긴다. 10분 카운트 묶음은 **기각**했다(쓰기가 안 줄고 "누구의·언제"가 사라진다). WORM_Audit_Logs 재사용도 기각했다. |
| 4 | 보존·위변조 | **730일** 보존한다. 매일 해시로 봉인해 `AccessLogSeals`와 기존 WORM 체인에 회사당 하루 1건을 남긴다. 기존 크론 3종은 대상 컬렉션이 달라서 재사용할 수 없다. 보안 규칙은 바꿀 필요가 없다. |
| 5 | 다운로드 | 서버 2곳은 자동으로 기록된다. 브라우저 7곳은 기록 저장에 실패하면 다운로드를 중단한다. |
| 6 | 점검 | 체크 기록만으로는 부족하다. 기간 조회, 이상징후 6종 자동 표시, 결과·조치 기록, 내부 관리계획 문구의 4요소가 최소선이다. |
| 7 | 처리방침 | §7의 문장을 쓴다. 배포 후 첫 봉인을 확인한 다음에 게시한다. |

**숨은 제약: 저장 1 GiB.** 쓰기보다 저장 한도에 먼저 닿는다. 2년 보존이면 회사당 약 43MB가 쌓여서 15개사 언저리에서 0.65GB가 된다(§1 계산). 색인 면제(§3)는 필수이고, 10개사 근처에서 Blaze 전환 또는 R2 장기 보관 여부를 사장님께 물어야 한다.

---

## 1. 기록 대상 범위

**결론**: 개인정보를 처리하는 경로만 기록하고, 비개인정보 API는 기록하지 않는다. 범위 정의는 기존 개인정보 권한 정의(`src/lib/mfaPolicy.ts:91-99`의 canViewHR·canViewAllPayroll·canViewEvaluations·canViewFinance·canManageSettings·canManageEmployeeId, 사장님 10-06 카드 1 A)와 맞춘다.

| 접두어 | 수 | 실제 라우트(`src/app/api/` 아래) | 이유 |
|---|---|---|---|
| `/api/hr` | 26 | hr, attendance, contracts, departments, education, evaluations, labor-compliance, leave, leave-policy, leave/adjust, leave/balance, mbo, payroll, payroll-settings, payroll/lock, recruiting, recruiting/download-sar, set-claims, severance/provision, staff, staff/effective-permissions, staff-invites, staff-invites/[id]/cancel, staff-invites/[id]/reissue, staff-invites/import, wbs-timesheet | 인사·급여·근태·평가·채용·초대 |
| `/api/companies/{approve-staff,staff-modules,staff-update}` | 3 | 같음 | 직원 계정·권한 부여(제5조③ 권한 기록과도 겹침) |
| `/api/settings/rank-permissions` | 1 | 같음 | 직급 권한 |
| `/api/settings/backups` | 1 | 같음 | 회사 전체 내보내기 = 다운로드 |
| `/api/approval` | 7 | approve, doc, docs, forms, policy, proxy-delegate, verify | 휴가(병가 사유 포함)·인사 결재 문서 |
| `/api/crm`, `/api/sales/crm` | 4 | crm/ocr/business-card, sales/crm/{customers,leads,opportunities} | 고객 담당자 이름·연락처, 명함 |
| `/api/scm/clients` | 2 | scm/clients, scm/clients/[id] | 거래처 담당자 |
| `/api/finance/{expenses,quick-expense,cards,bank,counterparties,journal/receipt-proxy}` | 15 | expenses, quick-expense, cards/{claim,codef/connection,codef/sync,manual}, bank/{accounts,transactions,transactions/[id]/{candidates,journal,match,unmatch}}, counterparties, counterparties/[id], journal/receipt-proxy | 직원 경비, 카드 소지자, 계좌 거래 상대, 개인사업자, 영수증 이미지 |
| 신규 `/api/audit/{access-logs,access-log-reviews}` | 2 | 신규 | 점검자가 기록을 열람한 사실도 남긴다 |

- 59개 모두 api-auth를 지난다. verifyUser 52개, `authorize`를 거쳐 verifyUser를 부르는 finance/bank 5개(`bank/transactions/bankApi.ts:27`), verifyTokenWithMfa를 직접 부르는 2개(hr/set-claims, hr/severance/provision)다. route 파일을 grep해 실측했다.
- 기록원은 이 밖에 셋이 더 있다. 로그인(§2), SDK 직접 조회 화면 6곳(§2), 다운로드 9곳(§5)이다.

**제외 대상과 이유**
- 나머지 204개 API는 제외한다. 재고·생산·QMS·회계 원장/결산·VAT·예산·대시보드·외부 API·크론·공개 API로, 개인정보 처리 업무가 아니거나 법인 정보다.
- 협업용 사내 연락처 조회도 제외한다. 메신저, 결재선, 근무표, 발주 담당자 선택 화면이 Users 목록을 읽는다(`components/messenger/useMessengerChat.ts:36`, `components/approval/approval-form/useApprovalFormData.ts:45`, `app/[lang]/production/shifts/components/ShiftsContent.tsx:47`, `components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:58`, `components/mobile/MobileRightDrawer.tsx:44`, `components/LimitWarningBanner.tsx:38`). 이 범위 설정은 **내부 관리계획에 명시하고 변호사 확인**을 받는다.
- 정보주체 본인 처리(출퇴근, 본인 휴가 신청)는 제8조① 괄호에 따라 의무가 아니다. 다만 본인 처리와 타인 처리를 구분하는 비용이 더 크므로 그냥 기록한다. 과잉 기록은 무해하다.
- 거래처 목록의 SDK 조회(`hooks/clients/useClientsData.ts`)는 P2로 미룬다.

**검토하고 버린 대안**
- 전체 263개 API 기록: 쓰기가 3~4배로 늘고 점검 화면이 잡음으로 덮인다.
- 개인정보 권한 보유자만 기록: 요청마다 권한 조회 읽기가 붙는다(`src/lib/mfaPiiGate.ts:44`). 게다가 권한 없는 사람의 시도, 즉 가장 중요한 기록을 놓친다.

**무료 한도 계산** (가정: 10개사, 회사당 20명 = 대표 1 + 담당 2인 취급자 3명 + 일반 17명, 영업일 기준)

| 기록원 | 회사당 산식 | 회사당/일 |
|---|---|---|
| 로그인(LOGIN) | 20명 × 1.2회 | 24 |
| 일반 직원 본인 업무 API(출퇴근 2, 결재 1, 기타 0.5) | 17 × 3.5 | 60 |
| 취급자 업무 API(인사·결재·재무 일부·CRM) | 3 × 60 | 180 |
| 화면 조회 신호(VIEW, 10분 중복 제거) | 3 × 15 | 45 |
| 다운로드 | — | 1 |
| **합계** | | **약 310** |

- **쓰기**는 10개사 약 3,100건/일로 2만의 15.5%다. 월말 급여 시기 2배를 가정하면 31%다. 로그만으로 50%에 닿는 시점은 약 32개사이고, 월말 기준으로는 16개사다.
- **현재 앱의 하루 쓰기량은 측정하지 못했다.** 콘솔 7일 평균을 사장님이 확인해야 한다. 특히 `hooks/useRealtimePresence.ts:43`의 10초 heartbeat는 협업 문서 하나를 한 명이 8시간 열어 두면 2,880쓰기를 낸다. 이것이 로그보다 큰 위협이다.
- **읽기**는 약 720건/일로 1.4%다. 내역은 로그인 시 Users 240, 봉인 작업의 버킷 200·봉인 확인 70·회사 목록 10, 삭제 질의 200이다. 점검 화면은 회사당 월 약 600건이라 무시할 수준이다.
- **삭제**는 보존 만료 버킷 약 200건/일로 1%다.
- **저장**은 이벤트당 약 160B, 버킷 문서당 약 490B(색인 면제 시)다. 회사당 하루 약 60KB이고 2년이면 약 43MB다. 10개사 2년은 약 0.43GB, 15개사는 약 0.65GB다. **색인을 면제하지 않으면 약 3배**가 되어 10개사 2년에 약 1.3GB로 한도를 넘는다. 계산식은 Firestore 공식 저장 규칙(문서 이름 + 필드 + 32B, 배열은 원소마다 array-contains 색인)을 따랐다.
- 승격 트리거: 저장이 0.4GB에 닿거나 쓰기가 일 1.4만 건에 닿으면 Blaze 전환 또는 R2 장기 보관(P2)을 사장님께 묻는다. 비용은 [추측] 이 규모에서 월 1달러 미만이다.

---

## 2. 기록 지점

**결론**: `src/lib/api-auth.ts`의 `verifyTokenWithMfa`(129-160) 한 곳에 넣는다. `verifyUser`(162)와 `verifyIdentity`(186)가 모두 이 함수를 부르고, 이 함수를 직접 부르는 2개 라우트도 포함된다. verifyUser에만 넣으면 그 2개가 빠진다.

**삽입 코드** (api-auth.ts는 현재 **199줄**이라 line-guard 기준선을 넘지 않도록 순증 0줄로 맞춘다)
```ts
// 148-153 교체 (6줄 → 6줄)
const pathname = requestPathname(request);
const gate = accessGate(decoded, userData, pathname);
const pii = gate ? null : await piiMfaGate(uid, userData, pathname, getAdminDb());
await recordApiAccess(request, pathname, uid, userData, (gate ?? pii)?.error);
if (gate) return { error: gate.error, status: gate.status };
if (pii) return { error: pii.error, status: pii.status };
// 173-174 → const path = requestPathname(request);  (−1줄), import +1줄 → 199줄 유지
```

**`recordApiAccess` 규칙**
- 범위 밖 경로이거나 `company_code`가 없으면 곧바로 반환한다. 범위 밖 요청의 비용은 0이다.
- uid를 확인하지 못한 요청(401)은 기록하지 않는다. 익명 요청으로 쓰기 한도를 태우는 공격을 막기 위해서다.
- **절대 throw하지 않는다(fail-open).** 로그 실패 때문에 업무 요청을 막지 않고, 실패는 console.error로 남긴다.
- 쓰기는 `after()`(next/server)로 응답 뒤에 실행해 지연을 0으로 만든다. 설치본 16.3.8 문서(`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`)가 Route Handler에서 응답 뒤 실행, 오류 응답에도 실행, 활동 로그 용도를 명시한다. 테스트처럼 요청 범위 밖이라 `after`가 throw하면 `await`로 대신 실행한다.

**정보주체 추출** (순수 함수 한 곳)
1. 경로: pathname을 그대로 저장한다. 동적 id가 들어 있다(예: `/api/hr/staff-invites/{id}/cancel`).
2. 쿼리: 비밀 키(`token|secret|password|key|code|otp|pin`, 대소문자 무시)를 지우고 200자로 잘라 `q`에 넣는다. 허용 id 키의 값은 `s`에도 넣는다.
3. JSON 본문(POST/PUT/PATCH/DELETE): `request.clone()`으로 읽는다. 조건은 `!request.bodyUsed`, content-type이 JSON, 64KB 이하다. 최상위와 '객체 배열 1단계'에서 다음 허용 키의 값만 꺼낸다: `uid, uids, targetUid, targetUids, workerUid, employee_uid, employeeUid, userId, staffId, applicantId, candidateId, customerId, leadId, clientId, docId, id, ids`. 값은 `/^[A-Za-z0-9_-]{1,128}$/`에 맞는 것만, 최대 50개까지다. 키 허용목록과 값 패턴을 이중으로 걸어 **이름·전화·이메일 값은 복사하지 않는다.**
   - 실측한 본문 키: hr/staff·companies/approve-staff·hr/set-claims는 `targetUid`, hr/evaluations는 `workerUid`, hr/payroll은 `employee_uid`, download-sar는 `applicantId`(route.ts:70), companies/staff-modules는 `assignments[]`.
4. 이 셋에서 id를 얻지 못하면 `s`를 비우고 `q`(조회조건)로 대신한다. 목록 GET은 서버가 응답 건수를 보지 못하기 때문이다. 이 경우 "누구의"가 약하다는 한계가 있다. [추측] 해설서가 '다수 조회 시 조회조건 기록'을 허용하는지는 확인하지 못했다. P2에서 주요 목록 API의 응답 id를 보강한다.

**성공 여부**: api-auth는 응답을 보지 못한다. 성공 여부는 제2조제3호의 법정 항목이 아니므로 기록하지 않는다. `r`에는 게이트 결과(`OK`, `MFA_REQUIRED` 등)만 남긴다. 한계: verifyUser 뒤쪽의 모듈 구독 거부(api-auth.ts:175-178)는 `OK`로 남는다.

**로그인**: `/api/auth/session` POST는 로그인 때만 불리지 않는다. 인증 동기화와 401 재시도 때마다 불린다(`contexts/auth/authSessionSync.ts:18`, `contexts/AuthContext.tsx:99`). 그래서 `createSessionCookie` 성공(route.ts:76) 뒤 검증된 토큰의 `auth_time`이 120초 이내일 때만 `LOGIN`으로 기록한다. Users 문서는 이때만 1회 읽는다. 라우트에는 `recordLoginIfFresh(token, request)` 한 줄만 추가한다(현재 172줄).

**SDK 직접 조회 (가장 큰 구멍)**: HR 화면 다수가 서버를 거치지 않고 Firestore를 직접 읽는다. api-auth 훅은 이 조회를 보지 못한다.
- 대상: `hooks/useStaffManagement.ts:83`(회사 전원 Users), `hooks/hr/useHrDashboardLoader.ts:42-54`(월 근태·급여·휴가 전체, HR 전체 조회 분기만), `hooks/paystub/usePayStubAttendance.ts:34`, `hooks/useRecruitingAts.ts:62`(지원자), `components/settings/marketing-consent/useMarketingConsentList.ts:27`, `hooks/ai-context/domainContextFetchers.ts:48-49`(AI 컨텍스트용 급여·휴가 전량).
- 각 조회 성공 지점에 신호 한 줄 `logPiiView(screen, { ids, count, q })`를 넣는다. 신호는 `POST /api/audit/access`로 가고, uid·IP·시각은 서버가 정한다. 같은 키는 10분 안에 중복 제거하고, 실패는 삼킨다.
- **한계(문서에 명시)**: 개발자도구로 SDK를 직접 부르면 신호를 건너뛸 수 있다. 이를 막으려면 해당 읽기를 서버 API로 옮겨야 하고, 그러면 훅이 자동으로 기록한다. 이 작업은 P2다.

**검토하고 버린 대안**
- 라우트마다 기록: 59개 파일을 고쳐야 하고 누락·불일치 위험이 크다.
- `proxy.ts`: `/api`를 매처에서 제외하고(proxy.ts:31,110) 토큰 검증도 하지 않는다.
- 응답 래퍼 `withAccessLog`: 성공 여부는 얻지만 59개 export를 고쳐야 한다. 고위험 라우트만 P2로 한다.
- 보안 규칙으로 '열람 티켓' 강제: 우회는 막지만 onSnapshot 재평가와 사내 연락처 읽기까지 깨질 위험이 있다. 시행 3주 전에 넣을 변경이 아니다.
- Cloud Audit Logs(데이터 액세스): [추측] 1년 보관에는 결제 계정이 필요한 사용자 지정 로그 버킷이 있어야 하므로 Spark에서는 불가하다.

---

## 3. 저장 위치·형식

**결론**: 새 하위 컬렉션 `Companies/{cc}/AccessLogs/{YYYY-MM-DD}_{uid}`를 쓴다. 날짜는 KST로, `src/lib/kst.ts:35`의 `toKstDateString`을 쓴다. 문서 하나가 한 사람의 하루다.
```
{ uid, name, rank, role, ua,                       // 마지막 값으로 덮어씀, ua ≤120자
  count: FieldValue.increment(1), last_at: FieldValue.serverTimestamp(),
  events: FieldValue.arrayUnion({ t, k, m, p, q, s, n, ip, r, i }) }   // set(..., { merge: true }) 1회
```
- `t`: `Date.now()`. serverTimestamp는 배열 원소에 넣을 수 없다.
- `k`: `API|VIEW|DOWNLOAD|LOGIN`.
- `m`: HTTP 메서드.
- `p`: 경로 또는 화면 id.
- `q`: 조회조건.
- `s`: 정보주체 id, 최대 50개.
- `n`: 대상 건수.
- `ip`: `src/lib/http/clientIp.ts:1`의 `getClientIp`.
- `r`: 게이트 결과.
- `i`: 8자 난수. 같은 밀리초의 동일 이벤트가 arrayUnion에서 하나로 합쳐지는 것을 막는다.
- undefined 값 제거는 `stripUndefined`(`src/lib/audit/wormLogger.ts:22`)를 재사용한다.
- 문서가 1 MiB를 넘으면(사람은 하루 수천 건을 넘지 못하므로 스크립트 남용 신호다) `{날짜}_{uid}_h{HH}` 문서에 같은 형식으로 쓰고 `overflow: true`를 단다. 점검 화면은 이를 이상징후로 표시한다.

**"같은 사용자·경로·10분 단위 묶음 1문서 카운트 증가" 판단**
- **쓰기 절감 효과가 없다.** Firestore 가격 문서에 "each `set` or `update` operation counts as a single write"라고 되어 있다(firebase.google.com/docs/firestore/pricing). increment 한 번도 쓰기 1회다.
- **카운트만 남기면 접속기록으로 인정받기 어렵다.** 건별 '언제'와 '누구의'가 사라진다. 2014 의결 제18호는 "언제, 누가, 누구의 개인정보를, 어떻게"를 요구한다.
- 묶음이 실제로 줄이는 것은 문서 수와 저장량(문서 이름, 32B 오버헤드, 색인)이다. 그래서 **건별 원소를 유지하는 묶음은 채택**하되, 단위는 10분이 아니라 하루로 잡아 문서 수를 최소화한다(회사당 하루 문서 수 ≈ 활성 사용자 수).

**검토하고 버린 대안**
- `WORM_Audit_Logs` 재사용: 이벤트마다 트랜잭션이 돈다(머리 문서 읽기 1 + 쓰기 2, wormLogger.ts:59-91). 쓰기가 2배이고 회사별 머리 문서에 경합이 생긴다. 게다가 **회사 전 직원이 읽을 수 있다**(firestore.rules:443-445). 누가 누구 정보를 봤는지가 전원에게 노출된다.
- `AuditLogs` 재사용: CREATE/UPDATE/DELETE 전용 형식이고(`src/utils/auditLogger.ts:10`), searchTokens 배열 색인 때문에 저장량이 크다. 참고로 호출 파일은 실측 4곳이다(9곳 아님).
- `SystemLogs`: 30일 삭제 크론의 대상이다(`cron/sweep-audit-logs/route.ts:24,32-39`). 1년 보관 위반이므로 **절대 여기에 쓰지 않는다.**
- 이벤트당 문서 1개: 저장량이 약 3배다.
- Upstash/R2 버퍼로 쓰기 묶기: Hobby 크론이 하루 1회라 최대 24시간의 유실 창이 생기고 부품도 늘어난다. 쓰기 한도에 닿을 때의 승격안으로 남겨 둔다.

**보안**: 경로가 `Companies/{cc}/...` 아래라 규칙의 와일드카드가 클라이언트 쓰기를 막는다(firestore.rules:5-8). read 허용 규칙도 없으므로 클라이언트 읽기도 거부된다. **따라서 보안 규칙 변경이 필요 없고**, rules-parity 게이트와 COBIL-admin 동기화도 필요 없다. 읽기는 대표·admin 전용 서버 API로만 한다.

**백업 제외 (필수)**: 카드 13에서 정한 일일 백업 `exportCompanyData`는 회사 아래 모든 하위 컬렉션을 순회한다(`src/lib/backup/exportCompanyData.ts:104-118`). AccessLogs가 포함되면 매일 2년치를 읽게 되어 읽기 한도를 넘고, 문서 수 상한 오류로 백업이 실패한다. `EXCLUDED_COLLECTIONS`(exportCompanyData.ts:3)에 `'AccessLogs'`를 추가한다.

**색인 면제 (필수, 승인 필요)**: `firestore.indexes.json`의 `fieldOverrides`에서 AccessLogs의 `events, uid, name, rank, role, ua, count, last_at, overflow` 9개 필드를 `"indexes": []`로 둔다. 배열 필드는 기본으로 원소마다 array-contains 색인이 생긴다(firebase.google.com/docs/firestore/query-data/index-overview, 면제하면 저장이 준다고 명시).
- 조회는 문서 ID 범위(`FieldPath.documentId()`, 기존 사용례 `services/sales/priceList.ts:184`)로만 하므로 필드 색인이 필요 없다.
- indexes-parity 게이트가 `../COBIL-admin/firestore.indexes.json`과 비교하므로(rules-parity.mjs:138과 같은 구조) **두 저장소를 같이 고치고** `firebase deploy --only firestore:indexes`를 실행해야 한다(사장님 승인).

---

## 4. 보존·위변조 방지

**보존: 730일(2년)**
- 이유 1: 휴가 유형에 병가(SICK)가 있다(`src/lib/hr/leaveTypes.ts:30`). 건강에 관한 정보로 보면 민감정보 처리 시스템(제8조①2호)이 될 소지가 있다. 이는 [법률 판단]으로, 변호사 확인이 필요하다.
- 이유 2: 여러 고객사의 정보주체를 합쳐 5만 명을 넘으면 어차피 2년이다(①1호).
- 이유 3: 1년과의 차이는 저장량뿐이다.
- 고유식별정보는 근거가 아니다. 주민번호·계좌번호는 저장하지 않게 되어 있다(`src/lib/hr/staffInvites/inviteRows.ts:24`, `components/staff/invites/StaffInviteImportModal.tsx:142`).
- 변호사가 1년으로 확인하면 상수 `ACCESS_LOG_RETENTION_DAYS` 하나만 바꾼다.

**새 작업 `cron/access-log-seal`**
- 매일 두 가지를 한다. (1) 최근 7일 중 봉인되지 않은 날을 봉인한다. 빠진 날은 이렇게 자동 복구된다. (2) 730일이 지난 버킷을 삭제한다. 조건은 `documentId() < kstDateStringAfterDays(-730)`이다(kst.ts:47, 음수 허용).
- 호출은 `minutely-dispatcher`가 한다. 기존 패턴(minutely-dispatcher/route.ts:6-8,22-28)을 따르며, 이 크론은 매일 00:00 UTC(09:00 KST)에 돈다(vercel.json:4-5). 전날 KST 하루가 끝난 지 9시간 뒤다.
- **디스패처 맨 앞에서 호출한다.** 앞 작업이 실패해도 봉인이 함께 빠지지 않게 하기 위해서다.
- vercel.json은 고치지 않는다. Hobby 크론 개수 제한이 불확실하기 때문이다[추측].
- 삭제된 회사(status DELETED)도 봉인·보존 대상이다.

**기존 크론을 재사용할 수 없는 근거**
- worm-log-archive는 AuditLogs를 5년 뒤 보관함으로 옮긴다(route.ts:24-39).
- worm-log-purge는 보관함을 10년 뒤 삭제한다(route.ts:23-35).
- sweep-audit-logs는 SystemLogs를 30일 뒤 삭제한다.
- 이름과 달리 WORM_Audit_Logs는 어느 크론도 건드리지 않는다.

**봉인 방법**
- 날짜 D의 버킷을 ID 순으로 읽어 `id + 키 정렬 JSON`(Timestamp는 밀리초로 변환)을 줄로 이어 sha256을 낸다.
- 결과를 `Companies/{cc}/AccessLogSeals/{D}`에 `{digest, docs, events, bytes, sealed_at}`로 저장한다.
- 같은 내용을 `logWORMEvent({actionType:'ACCESS_LOG_SEAL', targetModule:'access_log', targetId:D, after_state:{digest,docs,events}})`로 남긴다. wormLogger.ts:7의 유니온에 `'ACCESS_LOG_SEAL' | 'ACCESS_LOG_REVIEW'`를 추가해야 한다.
- 버킷이 0개인 날도 봉인한다. 기록 누락을 탐지하기 위해서다.
- 권장(3줄): 모든 회사를 봉인한 뒤 합산 해시를 `sendSecurityAlert`(`src/utils/alertWebhook.ts:13`, Discord/Slack)로 보낸다. Firestore 밖에 시각이 찍힌 증인이 생긴다.
- `verifyDay(cc, D)`는 해시를 다시 계산해 AccessLogSeals와 비교하고 `OK / TAMPERED / UNSEALED`를 낸다. 점검 API가 기간 내 날짜마다 호출한다.
- `bytes` 필드로 저장 추세를 보고 §1의 트리거를 판정한다.

**"기존 해시 체인으로 충분한가" → 그대로는 아니다.** 체인(wormLogger.ts:52-98)은 WORM 항목끼리만 묶고, 접속기록은 체인 밖에 있다. 하루 봉인으로 체인에 연결해야 변조가 드러난다. 그래도 남는 한계가 있다.
1. 당일분은 다음 날 09시 봉인 전까지 Admin SDK 보유자가 고칠 수 있다.
2. Admin 키 보유자가 기록과 체인 전체를 다시 계산하면 Firestore 안에서는 막을 수 없다. 외부 증인(웹훅)이 이 구멍을 줄인다.

제8조③의 '도난·분실'에는 세 가지로 대응한다. 클라이언트 접근 차단, 삭제 경로를 봉인 작업의 기간 조건 하나로 한정, Firestore 자체 복제다. Firestore 밖 사본은 P2로 미룬다. 카드 13에서 R2를 연결할 때 전날분 NDJSON을 함께 저장하면 되고, 봉인 때 이미 읽은 데이터라 추가 읽기는 0이다.

---

## 5. 다운로드 기록 지점

| 구분 | 위치 | 내용 | 방식 |
|---|---|---|---|
| 서버 | `app/api/hr/recruiting/download-sar/route.ts:55` | 지원자 이력서·사진 zip | 훅이 자동으로 `DOWNLOAD` 기록. 기존 `download_logs` 기록(:146-153)은 유지 |
| 서버 | `app/api/settings/backups/route.ts:10` | 회사 전체 내보내기 + 1시간 서명 URL(:56-68) | 훅이 자동으로 `DOWNLOAD` 기록 |
| 브라우저 | `components/staff/exportStaffExcel.ts:4` | 직원 명부(마케팅 동의자 필터 포함) | 신호 실패 시 중단 |
| 브라우저 | `components/hr/payStubExcelExport.ts:32` | 급여명세서 | 〃 |
| 브라우저 | `hooks/hr/usePayrollLedgerDownload.ts:29`(클릭 :132) | 급여대장 | 〃 |
| 브라우저 | `hooks/hr/useWithholdingExport.ts:75`(:136) | 원천징수 집계 | 〃 |
| 브라우저 | `hooks/ai-search/downloadHr.ts:6, :84, :142` | AI 검색 급여·근태·휴가 | 〃 (현재 196줄이라 함수당 1줄만 추가) |
| 브라우저 | `components/settings/marketing-consent/useMarketingConsentList.ts:140` | 마케팅 동의자 명단 | 〃 |
| 브라우저 | `lib/hr/staffInvites/inviteExcel.ts:158, :173` | 초대코드·오류목록(초대 대상 이름·연락처). :139 빈 양식은 제외 | 〃 |
| 선택(낮음) | `settings/compliance/worm/components/WormComplianceContent.tsx:76`, `settings/compliance/components/ComplianceContent.tsx:55`, `hr/recruiting/logs/components/RecruitingLogsContent.tsx:73` | 감사기록 CSV(작업자 식별자·IP) | 〃 |

- 서버 다운로드 판정은 범위 표의 `DOWNLOAD_ROUTES = {'POST /api/hr/recruiting/download-sar', 'POST /api/settings/backups'}`로 한다. 같은 경로라도 GET이면 `API`다.
- 브라우저 호출부는 `if (!(await logPiiDownload(screen, { ids, count, q }))) return;` 한 줄이다. 서버에 기록이 저장돼야 파일을 만든다. 실패하면 헬퍼가 토스트를 띄우고 중단한다. 토스트 문구는 .ts 한글 리터럴로 쓰며, 기존 관례(`usePayrollLedgerDownload.ts:134`)를 따른 것이라 i18n 게이트 대상이 아니다.
- 한계: 파일을 브라우저에서 만들기 때문에 개발자도구로 우회할 수 있다. 서버 생성으로 옮기는 것은 P2다.
- 비대상: 재무제표, VAT, 단가표, 생산·재고 내보내기는 개인정보가 아니다.

---

## 6. 점검 (제8조②)

**결론**: 체크박스 하나로는 부족하다. 조문은 점검의 "주기·방법·사후조치절차"를 정하고 **이행**하라고 한다. 그래서 무엇을 봤는지, 무엇이 이상했는지, 무엇을 했는지가 기록으로 남아야 한다. 최소 4요소는 다음과 같다.

1. **조회**: `GET /api/audit/access-logs?from&to[&uid]`
   - 대표·admin만 쓸 수 있다. 기존 관례(`app/api/settings/backups/route.ts:19`)를 따른다.
   - 기간은 31일 이하이고, 시각은 KST로 표시한다.
   - 이 열람 자체도 기록된다.
2. **이상징후 자동 표시 6종** (임계값은 설정 객체 하나에 둔다)
   1. 모든 다운로드
   2. 업무시간 외 접속(KST 22~07시, 주말)
   3. 하루 이벤트 500건 초과 또는 정보주체 합계 1,000명 초과
   4. 거부된 접근이 하루 5회 이상
   5. overflow 버킷
   6. 봉인 불일치·미봉인, 영업일 기록 0건
3. **점검 기록**: `POST /api/audit/access-log-reviews`
   - 저장 위치는 `Companies/{cc}/AccessLogReviews/{자동ID}`다.
   - 필드: `{period YYYY-MM, reviewer_uid, reviewer_name, reviewed_at, result NO_ISSUE|ISSUE_FOUND, anomaly_count, findings, actions}`.
   - WORM에도 1건(`ACCESS_LOG_REVIEW`)을 남긴다.
   - 덮어쓰지 않고 추가만 한다. `ISSUE_FOUND`이면 findings와 actions가 필수다.
4. **내부 관리계획 문구** (코드 밖. 사장님 작성, 변호사 검토)
   > 접속기록 점검: 개인정보 보호책임자는 매월 15일까지 전월 접속기록과 개인정보 다운로드 내역을 '설정 > 접속기록'에서 확인한다. 자동 표시된 이상징후(다운로드, 업무시간 외, 대량 조회, 반복 거부, 기록 누락·변조)는 해당 취급자에게 사유를 확인한다. 정당한 사유가 없으면 권한을 회수하고 계정을 정지하며, 유출이 의심되면 유출 대응 절차에 따른다. 점검 결과와 조치는 같은 화면에 기록하고 2년간 보관한다. 대상 범위: 인사·급여·근태·평가·채용, 직원 계정·권한, 결재, 고객·거래처 담당자, 직원 경비·카드·계좌 기능. 협업용 사내 연락처 조회는 제외한다.

**점검 주체**
- 고객사는 처리자로서 자기 취급자를 이 화면으로 점검한다.
- 코빌은 수탁자로서 운영자 접근을 점검해야 한다. COBIL-admin에는 아직 접속기록이 없다(P2).

**주기 근거**: 현행 고시는 주기를 내부 관리계획에 맡긴다. 월 1회는 종전 고시의 의무 주기(다운로드 사유 확인 포함)였던 것으로 기억한다. [추측] 2021년 고시 문언은 MCP로 조회하지 않았다.

**UI**: `settings/access-logs` 페이지를 새로 만들고 `components/settings/tabs/SecurityTabContent.tsx:85`의 감사로그 버튼 옆에 링크를 단다.

---

## 7. 처리방침 문장

> 회사는 코빌원에서 개인정보를 처리하는 기능에 접속한 기록(접속한 사람의 계정, 접속 일시, 접속지 IP 주소, 처리한 정보주체, 수행한 업무)과 개인정보 다운로드 기록을 2년간 보관하고, 하루 단위 해시값으로 위·변조 여부를 확인하며, 월 1회 이상 점검합니다.

**게시 조건**
1. P1을 배포한다.
2. 첫 봉인 성공을 확인한다. 배포 다음 날 09시 이후 `AccessLogSeals`를 본다.
3. 코빌 내부 월 점검 담당자를 지정한다.
4. COBIL-admin 운영자 접근을 기록하기 전까지는 운영자 접근을 주장하지 않는다. 문장 범위를 '코빌원 기능'으로 한정한 이유다.

**같이 고칠 곳**
- `_next/legal_20261006/PRIVACY_v2.md`의 보존표(:139 근처)에 행을 추가한다: `개인정보처리시스템 접속기록 | 개인정보의 안전성 확보조치 기준 제8조제1항 | 2년`.
- 같은 파일 :188 주석과 :303 미확인 항목을 갱신한다.
- `LAWYER_CHECK.md:15`는 "구현됨, 보존기간 1년/2년 판단만 확인"으로 바꾼다.
- 시스템 운영 로그 30일(:139)과는 다른 행이다.

---

## 8. 구현 계약용

레인 4개로 나눈다. OWNS는 겹치지 않는다. owns는 계약 작성 직전에 `git ls-files`로 실존 파일을 다시 열거한다.

**계약 A — 서버 코어 (먼저)**
- 신규
  - `src/lib/audit/accessLogScope.ts`: 접두어 표, `DOWNLOAD_ROUTES`, `isAccessLoggedPath`, `requestPathname`, 화면 id 열거, `ACCESS_LOG_RETENTION_DAYS`
  - `src/lib/audit/accessLogEntry.ts`: 순수 함수 `buildApiEvent`, `extractSubjects`, `sanitizeQuery`, `bucketId`
  - `src/lib/audit/accessLog.ts`: `recordApiAccess`, `recordClientEvent`, `recordLoginIfFresh`, `writeEvent`(overflow 포함), `after` 폴백
  - `src/app/api/audit/access/route.ts`: 신호 API. verifyUser, zod 검증, `checkRateLimit('access-beacon:'+uid,120,600)`, 204 응답
  - 테스트: `accessLogScope.test.ts`, `accessLogEntry.test.ts`, `accessLog.test.ts`, `src/lib/api-auth.accessLog.test.ts`, `src/app/api/auth/session/route.accessLog.test.ts`, `src/app/api/audit/access/route.test.ts`, `src/lib/backup/exportCompanyData.accessLogs.test.ts`
- 수정
  - `src/lib/api-auth.ts`: 순증 0줄, 199줄 유지
  - `src/app/api/auth/session/route.ts`: 1~2줄
  - `src/lib/backup/exportCompanyData.ts`: 1줄
  - `src/lib/audit/wormLogger.ts`: 유니온에 값 추가

**계약 B — 봉인·점검 (A 다음, C와 병렬)**
- 신규
  - `src/lib/audit/accessLogSeal.ts`: `stableStringify`, `digestDay`, `sealDay`, `verifyDay`, `purgeBefore`, `findAnomalies`, 임계값 객체
  - `src/app/api/cron/access-log-seal/route.ts`
  - `src/app/api/audit/access-logs/route.ts`
  - `src/app/api/audit/access-log-reviews/route.ts`
  - `src/app/[lang]/settings/access-logs/page.tsx`
  - `src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx`
  - `src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx`
  - 테스트: `accessLogSeal.test.ts`, `cron/access-log-seal/route.test.ts`, `cron/minutely-dispatcher/route.accessLog.test.ts`, `audit/access-logs/route.test.ts`, `audit/access-log-reviews/route.test.ts`
- 수정
  - `src/app/api/cron/minutely-dispatcher/route.ts`
  - `src/components/settings/tabs/SecurityTabContent.tsx`
  - `src/locales/{ko,en,ja,zh}.json`
- 지킬 것
  - 신규 파일은 각각 200줄 이하.
  - KST 표시는 `formatKstDate`/`toKstDateTimeString`을 쓴다(kst-guard).
  - 오류 응답은 `apiError`로 낸다(error-leak).

**계약 C — 브라우저 신호 (A 다음)**
- 신규
  - `src/lib/audit/accessBeacon.ts`: `logPiiView`는 실패를 삼키고 10분 중복을 제거한다. `logPiiDownload`는 boolean을 반환하고 실패 시 토스트를 띄운다. 둘 다 `apiFetch`(`src/lib/apiClient.ts:12`)를 재사용한다.
  - 테스트: `accessBeacon.test.ts`
- 수정 (VIEW)
  - `hooks/useStaffManagement.ts`(190줄)
  - `hooks/hr/useHrDashboardLoader.ts`(183)
  - `hooks/paystub/usePayStubAttendance.ts`
  - `hooks/useRecruitingAts.ts`
  - `components/settings/marketing-consent/useMarketingConsentList.ts`
  - `hooks/ai-context/domainContextFetchers.ts`
- 수정 (DOWNLOAD)
  - `components/staff/exportStaffExcel.ts`(async로 바꿈. 호출부 `StaffManagement.tsx:111`은 수정 불필요)
  - `components/hr/payStubExcelExport.ts`
  - `hooks/hr/usePayrollLedgerDownload.ts`
  - `hooks/hr/useWithholdingExport.ts`
  - `hooks/ai-search/downloadHr.ts`(196줄, +3줄까지만)
  - `lib/hr/staffInvites/inviteExcel.ts`
  - `useMarketingConsentList.ts`는 VIEW와 같은 파일

**계약 D — 색인 면제 (두 저장소, 승인·배포 필요)**
- 수정: `MY-DB/firestore.indexes.json`, `COBIL-admin/firestore.indexes.json`(바이트 동일)
- 배포: `firebase deploy --only firestore:indexes`(사장님 계정)

**신호 API 본문 계약** (A와 C를 묶는 값이므로 계약서에 그대로 옮긴다)
```ts
z.object({
  kind: z.enum(['VIEW', 'DOWNLOAD']),
  screen: z.enum(SCREEN_IDS), // VIEW: hr.staff, hr.dashboard, hr.paystub, hr.recruiting, settings.marketing-consent, ai.hr-context
                              // DOWNLOAD: dl.staff, dl.paystub, dl.payroll-ledger, dl.withholding, dl.ai-payroll, dl.ai-attendance,
                              //           dl.ai-leave, dl.marketing-consent, dl.invite-codes, dl.invite-errors (선택: dl.worm-csv, dl.audit-csv, dl.recruiting-logs)
  ids: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).max(50).default([]),
  count: z.number().int().min(0).max(1_000_000).optional(),
  q: z.string().max(200).optional(),
}) // kind와 screen 계열 불일치는 400. 본문에 ip가 있어도 무시하고 서버 헤더 IP를 쓴다
```

**테스트 목록** (변형 입력 포함. 거부 경로에는 부수효과 0회를 단언한다)
- 범위 판정
  - 포함: `/api/hr`, `/api/hr/payroll/`(끝 슬래시), `/api/hr/staff-invites/x/cancel`, `/api/finance/bank/transactions/x/match`, `/api/audit/access-logs`
  - 제외: `/api/hrx`, `/api/finance/ledger`, `/api/inventory/items`, `/api/audit/access`, `/api/companies/profile`
  - DOWNLOAD 판정: download-sar·backups는 POST만 DOWNLOAD, GET은 API
- 정보주체 추출
  - 포함: `{targetUid}`, `{employee_uid}`, `{workerUid}`, `{assignments:[{uid},{uid}]}`
  - 무시: 2단계 이상 중첩, `{phone,name,email}`
  - 51개 입력은 50개로 자른다. 이메일·공백 이름·129자 값은 제외한다.
  - 쿼리에서 `token`, `idToken`, `password`, `code`, `otp`, `pin`, `apiKey`를 대소문자 무관하게 제거한다. q는 200자로 자른다.
  - KST 경계: `2026-10-31T14:59:59.999Z`는 10-31, `15:00:00.000Z`는 11-01.
  - undefined는 제거되고, `i`는 매번 달라야 한다.
- recordApiAccess
  - 범위 밖, company 없음, uid 미해결: 쓰기 0
  - 정상: 쓰기 1, 경로 `Companies/{cc}/AccessLogs/{day}_{uid}`, merge
  - `bodyUsed`, multipart, 64KB 초과: 본문 없이 기록
  - Firestore 오류: throw 없음
  - 크기 초과 오류: `_h{HH}` 문서에 overflow
  - `after`가 throw: await 경로로 쓰기 1
- api-auth 배선
  - 통과: r=`OK`
  - accessGate 거부: r=`MFA_REQUIRED`, 기존 반환값은 그대로
  - piiMfaGate 거부: r=`MFA_ENROLL_REQUIRED`
  - verifyUser·verifyIdentity 경유: 각 1회만(이중 기록 없음)
- 로그인
  - auth_time 30초 전: LOGIN 1건
  - 10분 전: 0건
  - 세션 발급 실패, payload 깨짐, 회사 없음: 0건, throw 없음
- 신호 API
  - 비인증 401, 목록 밖 screen 400, kind 불일치 400, count 음수 400, ids 51개 400, 속도 초과 429: 모두 쓰기 0
  - 정상: 204, 쓰기 1, IP는 `x-forwarded-for`에서
  - Firestore 실패: 500
- 봉인
  - 키 순서가 달라도 같은 해시, 이벤트 1개를 바꾸면 다른 해시, 0개인 날도 봉인
  - verifyDay가 OK/TAMPERED/UNSEALED를 구분
  - 7일 백필, 이미 봉인된 날은 건너뜀
  - 삭제는 기준일 당일을 남기고 전날을 지운다. overflow 문서도 함께 지운다. 오늘·어제는 절대 지우지 않는다.
  - CRON_SECRET이 없으면 401이고 읽기·쓰기·삭제 0
  - 디스패처에서 봉인이 첫 번째로 호출된다
- 점검 API
  - 대표가 아니면 403이고 AccessLogs 읽기 0
  - 32일 범위, from>to, 형식 오류: 400
  - 경계: 21:59 아님 / 22:00 해당 / 06:59 해당 / 07:00 아님, 주말, 500건 아님 / 501건 해당, 거부 5회
- 점검 기록
  - 대표가 아니면 403, 쓰기 0
  - ISSUE_FOUND인데 findings가 비면 400
  - 정상: add 1 + WORM 1, set 0
- 브라우저 신호
  - 같은 키 10분 내: fetch 1회. 10분 1초 뒤: 2회. ids가 다르면 2회.
  - VIEW 실패는 throw 없음.
  - DOWNLOAD: 500이면 false·토스트 1회, 네트워크 오류면 false.
  - ids 60개는 50개로 잘라 보낸다.
  - 대표 파일 2개(exportStaffExcel, downloadHr): false이면 createObjectURL·writeBuffer 호출 0회.

**verify**
- 계약별로 해당 vitest 경로, `npm run typecheck`, `npm run lint`를 돌린다.
- 하네스 전체(`npm run harness`, 16게이트)는 클로드가 직접 돌린다. 특히 line-guard, kst-guard, i18n, indexes-parity를 본다.
- 실제 입력 통합 확인(클로드가 배포 후 또는 에뮬레이터에서):
  1. 테스트 계정으로 로그인한다.
  2. 직원 관리를 연다.
  3. `GET /api/hr/contracts`를 호출한다.
  4. 직원 엑셀을 다운로드한다.
  5. 버킷 하나에 LOGIN·VIEW·API·DOWNLOAD 4건이 IP·정보주체와 함께 있는지 본다.
  6. CRON_SECRET으로 봉인을 실행한다.
  7. 이벤트 하나를 수정한 뒤 TAMPERED가 나오는지 본다.

**일정**: A → (B ‖ C) → D. 10-28까지 main 반영, 10-29 배포, 10-30 09시 첫 봉인 확인, 10-31 시행과 함께 처리방침을 게시한다.

---

## 9. 리스크·엣지케이스

- **신호 우회**: SDK 직접 조회와 브라우저 다운로드는 개발자도구로 우회할 수 있다. 서버 경로 기록만 신뢰할 수 있다. 막는 길은 P2(서버 API 전환)뿐이다.
- **같은 문서 동시 쓰기**: 한 사람이 동시에 여러 요청을 보내는 정도는 괜찮다. 스크립트가 초당 수십 건을 보내면 경합 오류로 기록이 빠질 수 있다(fail-open). P2에서 개인정보 API에 사용자별 속도 제한을 건다.
- **게이트 결과의 한계**: 모듈 구독 거부는 `OK`로 남는다. 목록 GET은 조건만 남고 정보주체 id가 없다.
- **봉인 전 당일분**과 **Admin 키 전면 재계산**은 Firestore 안에서 막지 못한다. 외부 웹훅 증인으로 줄인다.
- **기존 테스트**: api-auth를 목으로 쓰는 테스트에서 새 쓰기 호출이 생길 수 있다. 깨지면 해당 테스트 파일에 `vi.mock('@/lib/audit/accessLog')` 한 줄만 추가한다. **단언 삭제는 금지**한다(authWiring.* 테스트는 verifyUser 자체를 목으로 써서 영향이 없다).
- **줄 수 한계**: api-auth.ts 199줄, downloadHr.ts 196줄, useStaffManagement.ts 190줄. 줄 수를 계약서에 박아 둔다.
- **디스패처 실패 연쇄**: 디스패처 맨 앞에서 호출하고 7일 백필로 복구한다.
- **쓰기 한도 초과 시 앱 전체 쓰기 정지**: 급여·근태 저장까지 멈춘다. 봉인 기록의 `bytes`·`events`로 추세를 보고 트리거에서 승격한다.

## 10. 확인하지 못한 것 (추측·법률 판단)

1. 해설서가 '다수 정보주체 조회 시 조회조건 기록'을 허용하는지.
2. 병가 기록이 민감정보(건강)인지. 1년과 2년 보존을 가르는 [법률 판단]이다.
3. 협업용 사내 연락처 조회를 범위에서 제외하는 것이 타당한지 [법률 판단].
4. 1만 명 미만 소상공인의 내부 관리계획 면제(제4조① 단서)가 제8조②의 이행 방식에 주는 영향.
5. 2021년 고시의 '월 1회 점검·다운로드 사유 확인' 문언(기억에 의존).
6. Spark에서 저장 1 GiB를 넘을 때의 동작. 공식 문서에서는 "billing 필요"만 확인했다.
7. Firestore 문서 크기 초과 오류 메시지 문자열. 실측해야 한다.
8. 단일 문서 초당 쓰기 권고치(이번에 조회한 문서에는 없었다).
9. Vercel의 x-forwarded-for 위조 방지.
10. Hobby 플랜 크론 개수 제한. 이 때문에 디스패처 경유로 피했다.
11. Spark에서 Cloud Audit Logs 장기 보관이 가능한지.
12. COBIL-admin의 회사 삭제 경로가 하위 컬렉션까지 지우는지. MY-DB 쪽은 soft delete다(`companies/delete/route.ts:32-33`).
13. 현재 앱의 하루 쓰기·저장 사용량(콘솔).
14. 운영 환경에 R2 자격증명이 설정됐는지(P2 의존).

## 11. 부수 발견 (범위 밖. 별도 작업 후보)

1. **채용 다운로드 이력 화면이 읽기를 거부당할 것으로 추정**(정적 판독, 실행 미확인). 규칙은 `companyCode`를 보는데(firestore.rules:934), 쓰는 쪽(download-sar/route.ts:149)과 쿼리(RecruitingLogsContent.tsx:31)는 `company_code`를 쓴다. 규칙을 고치려면 COBIL-admin과 동기화해야 한다.
2. **WORM_Audit_Logs를 회사 전 직원이 읽을 수 있다**(firestore.rules:443-445). 급여·인사 변경 전후 값이 노출될 수 있다.
3. **`/api/audit/worm` POST**: 인증된 누구나 임의의 WORM 항목을 쓸 수 있고, IP도 클라이언트가 보낸 값을 쓴다(audit/worm/route.ts:35-45). 호출부는 0건이다.
4. **카드 13 일일 백업**이 AuditLogs·WORM_Audit_Logs를 매일 전량 읽는다(exportCompanyData.ts:3,104-118). 감사로그가 쌓일수록 읽기 한도가 위험해진다.
5. **`useRealtimePresence` 10초 heartbeat**(hooks/useRealtimePresence.ts:43)가 Spark 쓰기 한도의 최대 위협이다.
6. **크론 이름이 오해를 부른다**: worm-log-archive/purge의 대상은 WORM_Audit_Logs가 아니라 AuditLogs/AuditLogsArchive다.
7. **AI 컨텍스트가 급여·휴가 전량을 클라이언트에서 읽는다**(domainContextFetchers.ts:48-49). 외부 AI로 보내는지는 확인하지 못했다. 처리방침의 위탁·국외이전 항목과 맞는지 확인해야 한다.
8. **COBIL-admin 운영자 접근에 접속기록이 없다.** 수탁자 의무(법 제26조 준용)를 생각하면 P2 필수다. 같은 버킷에 `actor_type:'operator'`로 쓰면 고객사 점검 화면에도 운영자 접근이 보인다.

## 12. 의사결정 카드

- **결정**
  - 개인정보 59개 라우트를 api-auth 한 곳에서 기록하고, SDK 조회·브라우저 다운로드는 신호 API로 보완한다.
  - 저장은 사람·하루 단위 버킷(건별 원소 유지)이다.
  - 2년 보존, 매일 해시 봉인 + WORM 체인 + 외부 웹훅 증인.
  - 점검 화면, 이상징후 6종, 점검 기록.
- **이유**
  - 한 곳 기록은 59개 파일 수정을 피하고 누락이 없다.
  - 카운트 묶음은 쓰기를 줄이지 못하고 "누구의·언제"를 잃는다(가격 문서, 2014 의결).
  - WORM 재사용은 쓰기 2배이고 전 직원에게 노출된다.
  - 2년은 병가와 5만 명 기준 어느 쪽 해석에도 맞는다.
- **제약**
  - Spark 쓰기 2만/일, 저장 1 GiB. 저장 한도에 먼저 닿는다(15개사 언저리).
  - Vercel 크론은 하루 1회다.
  - api-auth 199줄(line-guard).
  - 색인 면제는 두 저장소 동기화와 사장님 배포가 필요하다.
  - 신호 방식은 개발자도구로 우회할 수 있다.
- **다음 확인**
  - 콘솔에서 현재 하루 쓰기·저장량 측정(사장님).
  - 변호사: 1년/2년 보존, 범위 제외, 조회조건 기록.
  - 10-30 첫 봉인 확인 뒤 처리방침 게시.
  - P2: SDK 읽기 서버화, COBIL-admin 운영자 기록, R2 장기 보관 또는 Blaze.
