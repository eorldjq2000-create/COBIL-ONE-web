---
intent: "PGR32-APOL — 결재 정책 설정을 v2 회사 설정(approval_policy)으로 실제 연결한다. 서버 허용 키·값 형식 검증을 추가해 통합 브랜치 단위 시험 실패 1건(policy/route.test.ts)을 해소하고, 화면 훅을 Firestore 에서 v2 로 바꾼다."
risk: high
owns:
  - "src/server/operations/w4/types.ts"
  - "src/server/operations/w4/schemas.ts"
  - "src/server/operations/w4/approvalPolicySchema.ts"
  - "src/server/operations/w4/approvalPolicySchema.test.ts"
  - "src/hooks/useApprovalPolicy.ts"
  - "src/hooks/__tests__/useApprovalPolicy.v2.test.ts"
  - "src/components/approval/policy/ApprovalPolicyManage.tsx"
  - "src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx"
  - "src/app/api/approval/policy/route.test.ts"
  - "REPORT_PGR32-APOL.md"
owns_source: "클로드 확인(11-10 13:40) — 통합 브랜치. 실패 시험 src/app/api/approval/policy/route.test.ts 'accepts the company approval policy setting required by the management screen'(A-U8 이 추가, UpdateSettingSchema 가 approval_policy 키를 거부). 허용 키 src/server/operations/w4/types.ts:1-8, 스키마 schemas.ts:4-10(value z.unknown()), 라우트 src/app/api/v2/operations/settings/route.ts:8-37. 화면 훅 src/hooks/useApprovalPolicy.ts:23-24 Firestore onSnapshot, :52 옛 /api/approval/policy 저장. 훅 사용처 git grep: ApprovalPolicyManage.tsx:20, src/app/[lang]/approval/components/ApprovalClientWrapper.tsx:55. 정책 타입 src/types/approvalPolicy.ts:1-23."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 원인 (클로드가 확정했다)
- 서버 허용 키 목록(types.ts:1-8)에 approval_policy 가 없어 저장이 400 이다. 값은 z.unknown()(schemas.ts:8)이라 형식 검증이 없다.
- A-U8 의 화면(ApprovalPolicyManage.tsx:28-44)은 v2 설정을 불러오기만 하고 결과를 버린다. 실제 읽기는 Firestore(useApprovalPolicy.ts:23-24), 저장은 옛 /api/approval/policy(:52). 즉 연결이 비어 있다.

## 할 일
1. **실패하는 시험 먼저**
   - src/server/operations/w4/approvalPolicySchema.test.ts: (a) DEFAULT_APPROVAL_POLICY(src/types/approvalPolicy.ts:17-23) 통과 (b) signPolicyMode 'X' 실패 (c) thresholdAmount -1·1.5·10000000000001 실패 (d) 모르는 필드 `foo` 실패(strict) (e) updated_at·updated_by 를 보내면 실패(서버가 정하는 값) (f) form_policies 키 101개 실패, 값이 4가지 모드 밖이면 실패. 그리고 UpdateSettingSchema 로: (g) setting_key approval_policy + 잘못된 value → 실패 (h) setting_key mfa_enforced + value true → 지금처럼 통과(다른 키 영향 없음).
   - src/hooks/__tests__/useApprovalPolicy.v2.test.ts(첫 줄 `// @vitest-environment jsdom`): 가짜 fetch 가 GET /api/v2/operations/settings 이고 x-company-id 가 맞을 때만 `{settings:[{setting_key:'approval_policy', value:{...thresholdAmount:5000000}}]}` 를 준다 → 훅 policy.thresholdAmount === 5000000. 설정이 없으면 DEFAULT_APPROVAL_POLICY. updatePolicy → POST 1회, 본문 `{setting_key:'approval_policy', value:{...}}`, firebase/firestore 호출 0회(vi.mock 으로 단언).
2. src/server/operations/w4/approvalPolicySchema.ts 신규: `ApprovalPolicyValueSchema = z.object({ signPolicyMode: z.enum(['FLEXIBLE','STAMP_ONLY','SIGNATURE_REQUIRED','AMOUNT_THRESHOLD']), thresholdAmount: z.number().int().min(0).max(10_000_000_000_000), allowDrafterAutoStamp: z.boolean(), requireCommentOnReject: z.boolean(), form_policies: z.record(z.string().min(1).max(100), <같은 enum>).refine(o => Object.keys(o).length <= 100).optional() }).strict()`.
3. types.ts:1-8 에 'approval_policy' 추가. schemas.ts:4-10 의 UpdateSettingSchema 에 superRefine: setting_key === 'approval_policy' 이면 value 를 ApprovalPolicyValueSchema 로 검사해 실패 시 value 경로에 이슈 추가. 다른 키 동작은 그대로.
4. src/hooks/useApprovalPolicy.ts 를 v2 로: 읽기 = v2Fetch('/api/v2/operations/settings', { companyId }) 에서 setting_key 'approval_policy' 의 value 를 DEFAULT_APPROVAL_POLICY 위에 덮어씀(회사 id 는 같은 파일이 지금 쓰는 auth 값 대신 ApprovalPolicyManage.tsx:17 이 쓰는 activeCompanyId/me.company_id 방식과 같게). 저장 = v2Mutate('/api/v2/operations/settings', { method:'POST', companyId, body:{ setting_key:'approval_policy', value } }) 후 다시 읽기. firebase/firestore import 와 /api/approval/policy fetch 제거. 반환 모양({policy, loading, saving, updatePolicy})은 그대로 — 사용처 2곳(ApprovalPolicyManage.tsx:20, ApprovalClientWrapper.tsx:55)이 바뀌지 않게.
5. ApprovalPolicyManage.tsx:28-44 의 결과를 버리는 loadV2Settings useEffect 를 지운다(훅이 대신 읽는다). 저장 시 updated_at·updated_by 를 보내지 않는다.
6. src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx 를 새 훅 동작에 맞춘다: 저장 버튼 → POST /api/v2/operations/settings 1회, 본문 setting_key approval_policy. 단언 수는 줄이지 않는다.
7. 검증: npx tsc --noEmit, npx vitest run(전체 — policy/route.test.ts 실패 0 확인), npx vitest run -c vitest.ui.config.mts, 가드 2개. 요약 줄 원문을 REPORT 최종 검증 절에.

## 금지
- src/app/api/approval/policy/route.test.ts:'accepts the company approval policy...' 시험 삭제·완화.
- value 를 계속 z.unknown() 으로 두거나 approval_policy 만 검증 없이 통과시키는 것.
- 반환 모양 변경으로 ApprovalClientWrapper.tsx 수정이 필요해지는 것(owns 밖).
- 옛 /api/approval/policy 라우트 파일 삭제(다른 소비자 확인 전) — 호출만 끊는다.
- src/lib/v2/client.ts 수정.
