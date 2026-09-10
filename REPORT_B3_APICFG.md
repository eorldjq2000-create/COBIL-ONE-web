# B3 작업 완료 보고서: 고객앱의 API 키 문서 클라이언트 구독 제거

## 1. 개요 및 요약
- **목적**: 클라이언트 SDK가 `system_config/global_apis` 문서를 통째로 실시간 구독하던 구조를 도려내고, 서버 라우트(`/api/system/feature-toggles`)를 통해 안전하게 불리언 토글 2개(`taxInvoiceEnabled`, `cardEnabled`)만 페치하도록 전환.
- **보안 강화**: Firestore 규칙 조임에 의한 묵시적 기능 차단 방지 및 고객 브라우저로의 원시 API 키 노출 원천 차단.
- **실행 결과**: `npm run harness` 10개 게이트 전체 PASS (exit code: 0).

---

## 2. 수정 및 신규 파일 목록 (`owns` 대조)
| 파일 경로 | 작업 구분 | 줄 수 | 설명 |
| :--- | :---: | :---: | :--- |
| `src/app/api/system/feature-toggles/route.ts` | 신규 | 58줄 | Bearer 인증 토큰 검증, fail-closed 및 2개 토글 필드만 반환하는 서버 라우트 |
| `src/app/api/system/feature-toggles/route.test.ts` | 신규 | 159줄 | 401 무인증 거부, 키 유출 방지, fail-closed, 500 에러 처리 등 6개 단위 테스트 |
| `src/hooks/tax-finance/useApiConfigState.ts` | 수정 | 105줄 | 클라이언트 snapshot 제거, 서버 라우트 1회 fetch, 테넌트 우선순위 및 cleanup 유지 |
| `REPORT_B3_APICFG.md` | 신규 | - | 본 완료 검증 보고서 |

---

## 3. 완료 조건 1~10 검증 및 실제 출력 원문

### [조건 1] 클라이언트 구독 제거
`grep -rn "global_apis" src --include=*.ts --include=*.tsx | grep -v "/api/"` 실행 결과: 0건 (Exit Code: 1)
```bash
$ grep -rn "global_apis" src --include=*.ts --include=*.tsx | grep -v "/api/"
# 출력 없음 (0건)
```
전체 `src` 내 `global_apis` 검색 결과 (전부 `/api/` 내부 서버 측 코드에만 존재):
```
src/app/api/ai/advanced/route.ts:24:    // 여기서는 system_config/global_apis 또는 현재 회사의 설정 등 구조에 따라 가져옵니다.
src/app/api/ai/advanced/route.ts:25:    // 하지만 현재 COBIL-admin에서 저장하는 경로는 'system_config/global_apis' 입니다.
src/app/api/ai/advanced/route.ts:28:      const apiDoc = await db.collection('system_config').doc('global_apis').get();
src/app/api/crm/ocr/business-card/route.ts:55:    const apiKeyDoc = await adminDb.collection('system_config').doc('global_apis').get();
src/app/api/external-apis/tracking/route.ts:111:    // 1. system_config/global_apis 확인 (관리자 토글)
src/app/api/external-apis/tracking/route.ts:114:    const configSnap = await adminDb.doc('system_config/global_apis').get();
src/app/api/finance/journal/ocr/route.ts:47:    const apiKeyDoc = await adminDb.collection('system_config').doc('global_apis').get();
src/app/api/finance/tax/ocr/route.ts:49:    const apiKeyDoc = await adminDb.collection('system_config').doc('global_apis').get();
src/app/api/finance/weather/route.ts:54:    // Retrieve KMA API Key from global_apis config doc
src/app/api/finance/weather/route.ts:56:    const configSnap = await db.collection('system_config').doc('global_apis').get();
src/app/api/scm/edi856/sftp/route.ts:67:    // 4. 관리자 토글 및 SFTP/전송 정보 확인 (system_config/global_apis)
src/app/api/scm/edi856/sftp/route.ts:68:    const configSnap = await adminDb.doc('system_config/global_apis').get();
src/app/api/summarize/route.ts:19:  const snap = await adminDb.collection("system_config").doc("global_apis").get();
src/app/api/system/feature-toggles/route.test.ts:28:            if (docId === "global_apis") {
src/app/api/system/feature-toggles/route.ts:30:    const docSnap = await adminDb.collection("system_config").doc("global_apis").get();
src/app/api/system/feature-toggles/route.ts:52:    console.error("[Feature Toggles] Failed to read global_apis:", dbError);
```

### [조건 2] 🔴 키 유출 방지 (반환 객체 리터럴 및 테스트 단언)
서버 라우트 반환 객체 리터럴 인용 (`src/app/api/system/feature-toggles/route.ts:44-50`):
```ts
    const data = docSnap.data();
    return NextResponse.json(
      {
        taxInvoiceEnabled: Boolean(data?.tax_invoice_enabled),
        cardEnabled: Boolean(data?.card_enabled),
      },
      { status: 200 }
    );
```
테스트 단언문 (`src/app/api/system/feature-toggles/route.test.ts:89-100`):
```ts
    expect(body).toEqual({
      taxInvoiceEnabled: true,
      cardEnabled: true,
    });
    expect(body).not.toHaveProperty("apiKey");
    expect(body).not.toHaveProperty("secretKey");
    expect(body).not.toHaveProperty("popbill_corp_num");
    expect(body).not.toHaveProperty("codef_client_id");
    expect(body).not.toHaveProperty("codef_client_secret");
    expect(body).not.toHaveProperty("tax_invoice_enabled");
    expect(body).not.toHaveProperty("card_enabled");
    expect(Object.keys(body).sort()).toEqual(["cardEnabled", "taxInvoiceEnabled"]);
```

### [조건 3] 무인증 거부 (401 반환)
테스트 실행 확인:
```
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > rejects unauthorized requests without Authorization header (returns 401) 6ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > rejects invalid Bearer token with 401 1ms
```

### [조건 4] fail-closed vs 500 에러 구분
- **문서 부재 / 필드 누락 시**: 200 OK + `{ taxInvoiceEnabled: false, cardEnabled: false }`
- **Firestore 읽기 오류 시**: 500 Internal Server Error + `{ error: "Failed to read feature toggles" }`
테스트 실행 확인:
```
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > returns fail-closed { taxInvoiceEnabled: false, cardEnabled: false } when document does not exist 1ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > returns fail-closed { taxInvoiceEnabled: false, cardEnabled: false } when document exists but fields are missing or undefined 1ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > returns 500 error when firestore read fails (distinguishing read failure from disabled flags) 4ms
```

### [조건 5] 테넌트 우선순위 유지 (코드 인용)
`src/hooks/tax-finance/useApiConfigState.ts:65-87`:
```ts
        // 2. 테넌트(회사)별 설정 감시 (있으면 글로벌 설정 덮어쓰기)
        if (company_code) {
          const { doc } = await import("firebase/firestore");
          if (isCancelled) return;

          tenantUnsub = safeOnSnapshot(
            doc(db, "Companies", company_code, "config", "apis"),
            (snapshot) => {
              if (isCancelled) return;
              if (snapshot.exists()) {
                const data = snapshot.data();
                // 테넌트 설정이 우선 (만약 값이 없다면 글로벌 Fallback)
                setIsPopbillEnabled(data.tax_invoice_enabled ?? globalPopbill);
                setIsCodefCardEnabled(data.card_enabled ?? globalCodef);
              } else {
                // 테넌트 설정 문서가 아예 없으면 글로벌 설정 따름
                setIsPopbillEnabled(globalPopbill);
                setIsCodefCardEnabled(globalCodef);
              }
            },
            "Tenant APIs Config"
          );
        }
```
- **방향 1**: 테넌트 설정 문서가 존재하면 `data.tax_invoice_enabled ?? globalPopbill`로 테넌트 설정 우선 적용.
- **방향 2**: 테넌트 설정 문서가 없으면(`else`) 글로벌 설정(`globalPopbill`, `globalCodef`)을 그대로 따름.

### [조건 6] cleanup 유지 (코드 인용)
`src/hooks/tax-finance/useApiConfigState.ts:96-101`:
```ts
    return () => {
      isCancelled = true;
      abortController.abort();
      tenantUnsub();
    };
```
- 언마운트 시 `isCancelled = true` 플래그로 비동기 상태 변경 방어
- `abortController.abort()`로 진행 중인 HTTP 요청 취소
- `tenantUnsub()`로 테넌트 Firestore snapshot 리스너 정리 (메모리 누수 방지)

### [조건 7] 반환 계약 무변경
- 소비처 `src/hooks/useTaxFinance.tsx:29`:
```ts
29:   const { isPopbillEnabled, isCodefCardEnabled } = useApiConfigState(appUser?.company_code ?? undefined);
```
- 제공처 `src/hooks/tax-finance/useApiConfigState.ts:103`:
```ts
103:   return { isPopbillEnabled, isCodefCardEnabled };
```
반환 프로퍼티 계약(`isPopbillEnabled`, `isCodefCardEnabled`) 100% 동일 유지.

### [조건 8] 전체 단위 테스트 실행 결과
명령어: `npx vitest run src/app/api/system/feature-toggles/route.test.ts --reporter=verbose`
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/MY-DB

 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > rejects unauthorized requests without Authorization header (returns 401) 6ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > rejects invalid Bearer token with 401 1ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > returns only taxInvoiceEnabled and cardEnabled without leaking sensitive raw API keys 2ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > returns fail-closed { taxInvoiceEnabled: false, cardEnabled: false } when document does not exist 1ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > returns fail-closed { taxInvoiceEnabled: false, cardEnabled: false } when document exists but fields are missing or undefined 1ms
 ✓ src/app/api/system/feature-toggles/route.test.ts > GET /api/system/feature-toggles > returns 500 error when firestore read fails (distinguishing read failure from disabled flags) 4ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  20:16:27
   Duration  429ms (transform 52ms, setup 0ms, import 162ms, tests 17ms, environment 0ms)
```

### [조건 9] 파일별 줄 수 (200줄 원칙 준수)
- `src/hooks/tax-finance/useApiConfigState.ts`: 105줄
- `src/app/api/system/feature-toggles/route.ts`: 58줄
- `src/app/api/system/feature-toggles/route.test.ts`: 159줄

### [조건 10] `owns` 밖 무손상 (`git status --short`)
```
 M PLAN.md
 M src/hooks/tax-finance/useApiConfigState.ts
?? REPORT_B3_APICFG.md
?? src/app/api/system/feature-toggles/
```
(사전 존재하던 untracked PLAN_*.md 및 B0/B3 디스패치 로그 파일 제외하고 이번 배치에서 `owns` 범위 밖 수정 없음)

---

## 4. 하네스 검증 결과 (`npm run harness`)
명령어: `npm run harness` (Exit Code: 0)
```
> my-db@1.0.0 harness
> node scripts/harness.mjs

========================================
  MY-DB 게이트 인프라 하네스 실행 시작 (병렬)
========================================

[1/10] api-smoke 완료 (PASS, 1.0s)
[2/10] line-guard 완료 (PASS, 2.1s)
[3/10] i18n 완료 (PASS, 3.1s)
[4/10] audit 완료 (PASS, 6.6s)
[5/10] typecheck:strict 완료 (PASS, 23.4s)
[6/10] lint 완료 (PASS, 25.3s)
[7/10] typecheck 완료 (PASS, 25.6s)
[8/10] coverage 완료 (PASS, 65.2s)
[9/10] secret 완료 (PASS, 75.1s)
[10/10] build 완료 (PASS, 108.8s)

========================================
              하네스 결과 요약           
========================================
게이트                결과      소요
----------------------------------------
lint               PASS     25.3s
typecheck          PASS     25.6s
typecheck:strict   PASS     23.4s
i18n               PASS      3.1s
line-guard         PASS      2.1s
audit              PASS      6.6s
coverage           PASS     65.2s
build              PASS    108.8s
secret             PASS     75.1s
api-smoke          PASS      1.0s
----------------------------------------
10/10 통과 — PASS (총 소요시간: 109.0s)
========================================
```

---

## 5. 실시간성을 포기한 트레이드오프
1. **트레이드오프 배경**:
   - 기존에는 `safeOnSnapshot` 리스너를 통해 `system_config/global_apis` 문서를 실시간 구독하여 Firestore의 변경 사항을 실시간 반영하고 있었습니다.
   - 그러나 이로 인해 로그인한 모든 고객의 브라우저로 원시 API 키(Popbill 키, Codef 키 등)가 통째로 전송되는 중대한 보안 누출 위험이 있었으며, 관리자 규칙 강화 시 리스너 거부로 기능이 꺼지는 장애가 발생할 예정이었습니다.
2. **선택한 아키텍처**:
   - 컴포넌트 마운트 시점에 서버 라우트(`/api/system/feature-toggles`)를 1회 호출(1-shot fetch)하여 오직 불리언 2종(`taxInvoiceEnabled`, `cardEnabled`)만 수신합니다.
3. **트레이드오프 수용**:
   - 관리자가 글로벌 설정을 변경하더라도 고객 화면에 실시간 즉시 반영되지 않고, 사용자가 페이지를 새로고침하거나 컴포넌트를 재마운트할 때 반영됩니다.
   - 글로벌 기능 활성화 여부는 초 단위 실시간 동기화가 필요한 비즈니스 데이터가 아닌 시스템 관리 플래그이므로 불필요한 폴링 부하를 배제하고 실시간성을 포기하는 대신 **보안 무결성과 토큰 보호를 100% 확보**했습니다.

---

## 6. 하지 못한 것 (Incomplete Items)
- **없음 (0건)**: 계획서(PLAN.md) 상의 모든 요구사항(서버 라우트 신설, 인증 검증, 2개 토글 한정 반환, 단위 테스트 6건, 훅 서버 경유 전환, 테넌트 우선순위 및 cleanup 유지, 하네스 10/10 PASS) 완수.
