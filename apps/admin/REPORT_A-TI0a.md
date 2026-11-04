# REPORT_A-TI0a: 관리자 앱 팝빌 설정 보안 선행 조각 (A-TI0a)

- 계약: A-TI0a (A-TI0 분할 중 a쪽: 할 일 1·2·3·4·10번 및 단위 시험)
- 상태: 완료 (exit code 0)

## 1. 수정 및 생성 파일 목록 (owns 대조)

- [x] `src/lib/taxCrypto.ts` (신규, 145줄 — AES-256-GCM 봉투 암호화/복호화, 버전 키링, 외부 의존 Node crypto 전용, @/ import 배제)
- [x] `src/lib/taxCrypto.test.ts` (신규, 133줄 — 골든 벡터 V1/V2 독립 재계산 검증, 변조/형식/키링 회전/보안 누설 차단)
- [x] `src/lib/auth/stepUp.ts` (신규, 18줄 — 300초 이내 신선 재인증 판정 `isStepUpFresh`)
- [x] `src/lib/auth/stepUp.test.ts` (신규, 82줄 — 300초 정각 경계값, 미래 60초 허용 및 정책 함수 evaluateAdminMfa 연계)
- [x] `src/lib/popbillConfig.ts` (신규, 163줄 — 필드 상수, 식별자 가드, 입력값 검증, 라이브 전환 검증, 상태 뷰 순수 함수)
- [x] `src/lib/popbillConfig.test.ts` (신규, 146줄 — 필드 추출, 자격증명 바디 검증, 라이브 가드, 상태 뷰 격리)
- [x] `src/lib/popbillGuard.ts` (신규, 65줄 — authorizePopbill 인증/권한/속도제한, requireStepUp 가드)
- [x] `src/lib/popbillGuard.test.ts` (신규, 117줄 — AUTH_* 상태코드 매핑, 비 AUTH 에러 마스킹, superAdmin 가드, 속도제한)
- [x] `src/components/auth/stepUp.logic.ts` (신규, 97줄 — 순수 step-up 코드 검증, 한국어 오류 메시지 매핑, 재인증/코드확인 실행기)
- [x] `src/components/auth/stepUp.logic.test.ts` (신규, 117줄 — 6자리/백업코드 검증, 상태 매핑, deps 순차 실행 및 토큰 갱신)
- [x] `REPORT_A-TI0a.md` (신규)

*모든 파일이 owns 목록 범위 내에 있으며, 단일 파일 200줄 이하 제한(line-guard)을 철저히 준수함.*

## 2. 암호화 골든 벡터 (Golden Vectors)

고객 앱(TI-2)과 동일한 바이트 검증을 위해 시험 내 독립 재계산 함수 및 리터럴로 고정된 골든 벡터 문자열:

- **GOLDEN_V1**: `v1.AAECAwQFBgcICQoL.vz2nZxKTjwdLCPuqchzNzw.7ojt0dBbXYZ2FfJgAkPDaR4`
- **GOLDEN_V2**: `v2.AAECAwQFBgcICQoL.IUmbq6d6FedP-D4ZIiOMew.ibx2J_SDUSmcEaIMg9E-X48`

## 3. verifyAdmin.ts 미수정 결정 근거

- `src/lib/auth/verifyAdmin.ts:18`에 `AdminSession.authTime` 필드가 기정의되어 있음
- `src/lib/auth/verifyAdmin.ts:115`에서 토큰의 `auth_time`을 `session.authTime`으로 주입
- `src/lib/auth/verifyAdmin.ts:116~119`에서 `mfaResult.outcome`을 `session.mfa`로 주입
- `src/lib/auth/adminMfaPolicy.ts:64~69`에 따라 `outcome === 'ok'`는 사용자가 `mfa_enabled === true`이면서 커스텀 클레임(`admin_mfa_auth_time`)이 `auth_time`과 일치할 때만 반환됨
- 따라서 `session.mfa?.outcome === 'ok'`와 `session.authTime`의 조합만으로 2차 인증 등록 및 최신성 검증이 완전하므로 `verifyAdmin.ts`를 수정하지 않음

## 4. system-config/route.ts 전후 줄 수

- A-TI0a 분할 계약에 따라 `src/app/api/admin/system-config/route.ts` 수정은 A-TI0b(엔드포인트 4개 및 UI)에서 순서(A-PX → E-11 → A-TI0b → K-7)에 맞추어 진행함
- 변경 전: 192줄
- 변경 후: 192줄 (A-TI0a에서 무변경 유지)

## 5. verify 실제 실행 결과 (exit code 0)

실행 명령:
`npx tsc --noEmit && npx vitest run src/lib src/app/api/admin src/components/auth && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && npm run build && git diff --quiet HEAD -- src/lib/auth/verifyAdmin.ts && test "$(git diff -U0 HEAD -- '*.test.ts' '*.test.tsx' | grep -cE '^-.*expect\(')" = 0`

### verify 끝 10줄 출력

```text
Route (app)
┌ ○ /
├ ○ /_not-found
...
└ ○ /users

ƒ Proxy (Middleware)

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand

VERIFY_ALL_SUCCESS
```

- `tsc --noEmit`: PASS (exit code 0)
- `vitest run src/lib src/app/api/admin src/components/auth`: 81 files passed (81), 618 tests passed (618) (exit code 0)
- `line-guard`: 200줄 초과 파일 개수 25개 (기준선 26 이하 PASS, exit code 0)
- `kst-guard`: PASS (실측치 A=0, B=0, C=0, exit code 0)
- `npm run build`: Webpack 빌드 성공 (exit code 0)
- `verifyAdmin.ts diff`: 무변경 PASS (exit code 0)
- `test expect 삭제`: 0건 PASS (exit code 0)

## 6. 미처리 항목

- 없음 (A-TI0a 분할 계약의 할 일 1·2·3·4·10번 및 시험 100% 완료)

## 7. 범위 밖이라 안 고친 발견 사항

- 없음
