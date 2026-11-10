---
intent: "PGR35-OLDT2 — 합류 레인에서 깨진 생산 화면 시험 7건(5파일)과 관리자 CompanyLogsTab 시험 4건을 고친다. 시험 갱신 2곳(외주 모달, 관리자 로그 탭), 소스의 번역 함수 t 재조회 의존성 제거 3곳(시험은 그대로 통과해야 함), 그리고 MRP 생산지시 버튼의 실제 회귀 복구: v2 전환 때 사라진 같은 실행 고정 멱등키와 서버 응답 해석 실패 안내 문구."
risk: high
owns:
  - "src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx"
  - "src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx"
  - "src/components/costing/MonthlyActualTab.tsx"
  - "src/components/qms/instruments/QmsInstrumentsTab.tsx"
  - "src/components/qms/instruments/QmsCalibrationHistory.tsx"
  - "src/app/[lang]/production/__tests__/subcontract.ui.test.tsx"
  - "apps/admin/src/components/companies/CompanyLogsTab.test.tsx"
  - "REPORT_PGR35-OLDT2.md"
owns_source: "클로드 확인(11-10 19:35) — 합류 레인 pgr35-all a6a192af 에서 화면 시험 8건과 관리자 4건 실패 재현, 조사 에이전트가 실행·코드 대조. 시간 초과 3건(costing.ui.test.tsx, costingError.ui.test.tsx, qmsTabs.ui.test.tsx)의 원인: 번역 컨텍스트 src/contexts/LanguageContext.tsx:89 의 t 가 렌더마다 새 함수이고 소스가 useCallback 의존성에 t 를 넣어(MonthlyActualTab.tsx:65, QMS 두 탭) 시험 목이 렌더마다 새 t 를 돌려주면 재조회가 반복됨. 운영에서도 provider 가 다시 렌더될 때마다 재조회하는 잠재 결함. MRP 버튼 회귀: 옛 소스는 runId 별 고정 멱등키(idempotencyMapRef)와 응답 해석 실패 문구를 가졌고 새 소스 MrpCreateProductionOrderButton.tsx:57-100 은 v2Fetch 가 호출마다 새 키를 부여(src/lib/v2/client.ts:28-30, 이미 헤더가 있으면 존중)하고 비JSON 오류는 responseError 가 HTTP_번호 코드·영문 메시지로 변환(src/lib/v2/errors.ts:16-26). 외주 모달 시험 :124-153 은 준비 중 안내를 기대하는데 SubcontractIssueModal 등 3개가 실제 폼으로 바뀜. 관리자 로그 탭은 CompanyLogsTab.tsx:28-45 가 Firestore 대신 GET /api/admin/audit-log 를 부름."
verify: "npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/app/[lang]/production src/components/costing src/components/qms src/components/production && npx vitest run -c apps/admin/vitest.config.mts apps/admin/src/components/companies && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**시험 삭제·skip·단언 약화 금지, 기능 삭제 금지(사장님 규칙). 아래 세 종류를 섞지 마라: (A) 시험을 새 동작에 맞게 갱신, (B) 소스에서 t 의존성만 제거(시험은 한 줄도 고치지 않고 통과해야 함), (C) 소스 회귀 복구. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **(B) 시간 초과 3건 — 시험은 고치지 마라.** MonthlyActualTab.tsx:65 의 `useCallback(..., [companyId, t])` 에서 t 를 의존성에서 뺀다: `const tRef = useRef(t); tRef.current = t;` 를 두고 콜백 안의 t(...) 호출을 tRef.current(...) 로 바꾼다(동작 동일, 재조회만 막음). QmsInstrumentsTab.tsx 와 QmsCalibrationHistory.tsx 의 같은 의존성 `[companyId, t]`·`[instrument.code, companyId, t]` 도 같은 방식. costing.ui.test.tsx·costingError.ui.test.tsx·qmsTabs.ui.test.tsx 를 **수정하지 않은 채** 통과해야 한다 — 통과 전후 원문을 REPORT 에. 같은 패턴이 owns 밖 파일에 더 있는지 `git grep -nE "useCallback\(.*\[[^]]*\bt\b[^]]*\]"` 로 세어 REPORT 에 목록만 적는다(고치지 않는다).
2. **(C) MRP 생산지시 버튼 회귀 복구 — 실패하는 시험 먼저.** src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx 를 다시 쓴다: 시험의 목은 `@/lib/v2/client` 의 v2Fetch 를 대상으로(옛 apiFetch·firebase 목 제거), 첫 줄 목 모양은 같은 폴더 다른 시험과 같게. 새 시험:
   - (a) 비JSON 502 응답 — v2Fetch 가 `Object.assign(new Error('Request failed (502)'), { status: 502, code: 'HTTP_502' })` 로 reject → toast.error 가 정확히 '서버 응답을 해석할 수 없습니다. 다시 시도하세요.' 로 1회, toast.success 0회, 버튼 disabled 가 아님, v2Fetch 의 생산지시 POST 호출 정확히 1회(경로 '/api/v2/r/production-orders', method 'POST', 본문 item_id·bom_id·planned_quantity '10'·due_date).
   - (b) 같은 runId 로 다시 시도 — 첫 POST 가 `{ status: 500, code: 'INTERNAL', message: '서버 오류' }` 로 reject, 두 번째 클릭은 성공 → 두 POST 의 headers['Idempotency-Key'] 가 같은 비어 있지 않은 문자열.
   - (c) runId 가 바뀌면 새 키 — rerender 로 runId 를 'run-2' 로 바꿔 POST 하면 (b) 의 키와 다르다.
   - (d) 409 → toast.info 1회('이미 생성된 생산지시입니다' 계열 문구), toast.error 0회.
   - (e) 성공 → toast.success 1회, 버튼이 생성 완료로 비활성.
   시험을 돌려 (a)(b)(c) 가 실패(지금 소스: 멱등키 헤더 없음, 영문 메시지)하는 원문을 REPORT 에. 그다음 MrpCreateProductionOrderButton.tsx 를 고친다: (1) `idempotencyRef = useRef<{ runId: string; key: string } | null>(null)` 에 runId 별 `crypto.randomUUID()` 키를 보관(runId 가 바뀌면 새 키), v2Fetch 생산지시 POST 에 `headers: { 'Idempotency-Key': key }` 를 넘긴다(v2Fetch 는 이미 있는 헤더를 그대로 둔다 — client.ts:28-30), (2) catch 에서 `typeof err?.code === 'string' && /^HTTP_\d+$/.test(err.code)`(서버가 JSON 본문 없이 응답한 경우) 이면 `t('서버 응답을 해석할 수 없습니다. 다시 시도하세요.')` 를 보여 준다. 409 처리와 성공 처리는 그대로. BOM 자재 목록 전송과 소수 소요량 차단은 v2 생산지시가 BOM 에서 자재를 서버가 정하므로 되살리지 않는다 — 이 판단을 REPORT 에 한 줄로.
3. **(A) 외주 모달 시험 갱신.** src/app/[lang]/production/__tests__/subcontract.ui.test.tsx:124-153 의 시험 1개를 새 동작으로 바꾼다(삭제·skip 금지, 단언은 더 많아야 함). 먼저 src/components/production/subcontract/ 의 SubcontractIssueModal·ReceiveModal·SettleModal 3개를 읽어 실제 동작(필수 입력, 제출 버튼 이름·활성 조건, 취소 버튼, 제출 시 v2Fetch 호출)을 확인하고 3개 모달 각각에 대해: (a) '준비 중' 문구가 없다, (b) 제목과 입력 필드가 보인다, (c) 취소(또는 닫기) 클릭 시 onClose 정확히 1회, (d) 렌더만으로는 서버 호출이 없다(fetchMock 호출 0회 — 이 단언은 옛 시험에서 그대로 가져온다). 제출 호출을 검증하는 시험은 이미 costing_subcontract.ui.test.tsx:120,136,152 가 한다 — 중복해서 쓰지 마라.
4. **(A) 관리자 로그 탭 시험 갱신.** apps/admin/src/components/companies/CompanyLogsTab.test.tsx 의 옛 4건(:108~ where target_id / 다른 companyId / 0건 문구 / orderBy·limit)을 새 동작으로 바꾼다(3번·5번 시험은 통과 중이므로 그대로 둔다). `@/lib/firebase` 목에 `auth: { currentUser: null }` 을 추가하고 global.fetch 를 목으로: (1) 렌더 시 GET `/api/admin/audit-log?companyId=company-test-123&limit=20`(encodeURIComponent 적용 값) 정확히 1회, (2) companyId 를 'company-second' 로 rerender 하면 마지막 요청 URL 이 그 값으로 바뀜, (4) 응답 `{ rows: [] }` 이면 '최근 관리자 변경 로그가 없습니다' 문구(CompanyLogsTab.tsx:67)가 보이고 에러 문구('감사 로그를 불러오지 못했습니다')는 없음, (6) 토큰이 있을 때 headers 에 Authorization 'Bearer 토큰' 이 있고 limit=20 이 URL 에 있음, 토큰이 없으면 Authorization 헤더 없음. firebase/firestore 목은 호출되면 안 된다(호출 0회 단언 추가).
5. 검증(포그라운드): verify 전체, 그다음 `npx vitest run -c vitest.ui.config.mts` 화면 전체와 `npx vitest run -c apps/admin/vitest.config.mts apps/admin` — 이 계약과 무관한 실패 이름은 원문으로만 REPORT 에. 요약 줄 원문을 REPORT 에. 옛 시험 대비 새 시험 개수·expect 줄 수를 파일별 표로(줄지 않아야 함).

## 금지
- costing.ui.test.tsx·costingError.ui.test.tsx·qmsTabs.ui.test.tsx 수정(소스 쪽 t 의존성 제거로만 통과시킨다).
- MRP 버튼에서 v2Fetch 를 우회해 fetch 를 직접 부르는 것, 멱등키를 클릭마다 새로 만드는 것, 에러를 삼키는 것.
- 단언 삭제·완화, 시험 제한 시간 늘리기(testTimeout·waitFor timeout 증가 포함).
- src/lib/v2/client.ts·errors.ts 수정, owns 밖 파일 수정.
