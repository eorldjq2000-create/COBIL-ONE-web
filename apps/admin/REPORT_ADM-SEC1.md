# ADM-SEC1 관리자 앱 Next.js 원격 코드 실행 취약점 등 보안 업데이트 보고서

## 1. 수정 파일 목록 (OWNS 대조)
- **OWNS 범위:** `package.json`, `package-lock.json`, `scripts/harness/baseline.json`, `REPORT_ADM-SEC1.md`
- **실제 수정 파일:**
  - `package-lock.json`: `next` (16.3.8 -> 16.4.5), `@next/*` (16.3.8 -> 16.4.5), `qs` (6.16.0 -> 6.17.1), `sharp` (0.35.4 -> 0.35.5)
  - `REPORT_ADM-SEC1.md`: 보고서 신규 작성
- **미수정 파일 (OWNS 내):**
  - `package.json`: 기존 `"next": "^16.3.1"` 범위 내에서 `16.4.5`로 해결되어 변경 없음
  - `scripts/harness/baseline.json`: critical 0, high 0 기준선 유지 (현재 critical 0, high 0)
- **보호 대상 파일:** `firestore.rules`, `firestore.indexes.json`, `usagePricingLimits.ts` 변경 없음

---

## 2. npm audit 결과 요약 (전후 비교)

### 수정 전 (`npm audit --json`)
- **Critical:** 1 (`next` <=16.4.0)
  - GHSA-2464-fhr4-w9xw: Next.js Unauthenticated Remote Code Execution in Image Optimization API when SVG files are used (Critical)
  - GHSA-p3m5-59mp-jv5r: Next.js Denial of Service in App Router using Server Actions (High)
  - GHSA-673q-mjm6-r5xr: Next.js Unauthenticated Remote Code Execution in `use cache` functions returning typed arrays (Critical)
- **High:** 0
- **Moderate:** 12 (`@tailwindcss/typography`, `@vitest/coverage-v8`, `@vitest/mocker`, `gaxios`, `glob`, `google-gax`, `googleapis-common`, `minimatch`, `postcss-selector-parser`, `qs`, `rimraf`, `vitest`)
- **Low:** 0
- **Total:** 13

### 수정 후 (`npm audit fix` 실행 후, `--force` 미사용)
- **Critical:** 0 (완전 해소)
- **High:** 0 (완전 해소)
- **Moderate:** 11 (`qs` 해결로 1 감소, 나머지 11건 유지)
- **Low:** 0
- **Total:** 11

---

## 3. next.config.ts SVG 허용 여부 점검
- `images` 설정 내용:
  ```ts
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: '**.googleusercontent.com' },
      { protocol: 'https', hostname: 'firebasestorage.googleapis.com' },
      { protocol: 'https', hostname: '**.kakaocdn.net' },
    ],
  }
  ```
- **결과:** `dangerouslyAllowSVG` 옵션이 설정되어 있지 않음 (Next.js 기본값인 `false`로 SVG 렌더링/최적화 허용 차단 상태).

---

## 4. 경량 검증 (Light Verification) 결과

### 1) TypeScript 타입 체크 (`npm.cmd run typecheck`)
- **명령어:** `npm.cmd run typecheck` (`tsc --noEmit`)
- **종료 코드:** `0` (PASS)
- **출력:**
  ```
  > cobil-admin@1.1.4 typecheck
  > tsc --noEmit
  ```

### 2) 감사 가드 검증 (`node scripts/harness/audit-guard.mjs`)
- **종료 코드:** `1` (FAIL - 사유: 예외 항목 만료)
- **실제 출력:**
  ```
  [Audit Guard] Running npm audit --json...
  [Audit Guard] Running npm audit --omit=dev --json...
  [Audit Guard] 현재 취약점: critical=0, high=0, moderate=11, low=0 (기준선: critical=0, high=0)
  [Audit Guard] FAIL: critical 또는 high 취약점이 기준선을 초과했습니다!
    - 예외가 만료되었습니다: GHSA-vfj7-8cjw-p6xm (만료일: 2026-11-03, 기준일: 2026-11-04)
  취약 패키지 목록 (critical / high):
  ```
- **분석:**
  - `critical=0`, `high=0`으로 실제 치명적/고위험 취약점은 전무함.
  - 그러나 `scripts/harness/audit-exceptions.json`에 등록된 `GHSA-vfj7-8cjw-p6xm`의 만료일(`expires: "2026-11-03"`)이 경과하여 가드 정책(`auditPolicy.mjs`)에 의해 실패 처리됨.

---

## 5. 추가 점검 항목 및 발견 사항

1. **`scripts/harness/audit-exceptions.json` 만료 예외:**
   - `GHSA-vfj7-8cjw-p6xm` (tailwindcss 관련)이 `2026-11-03`부로 만료됨.
   - 현재 `npm audit` 취약점 목록에는 이 GHSA가 더 이상 나타나지 않음.
   - 단, `scripts/harness/audit-exceptions.json` 파일은 본 작업의 `OWNS` 범위 밖이므로 직접 수정하지 않고 보고함. (만료일 연장 또는 목록 비우기 필요)

2. **`postcss-selector-parser` override 필요 여부:**
   - 현재 `@tailwindcss/typography`의 하위 의존성인 `postcss-selector-parser <6.1.5`에 moderate 취약점(`GHSA-rj75-hqrm-r3gf`)이 존재함.
   - `mydb-cloud` 저장소와 동일하게 `package.json`의 `overrides`에 `"postcss-selector-parser": "^6.1.5"`를 추가하면 moderate 1건 추가 해소 가능함.

---

## 6. 완료 상태 및 후속 작업 안내
- 서브에이전트 계약에 따라 `git commit` 및 `git push`는 수행하지 않았습니다.
- 메인 오케스트레이터가 `audit-exceptions.json` 조치 및 전체 `npm run harness` 검증 후 커밋을 진행하면 됩니다.
