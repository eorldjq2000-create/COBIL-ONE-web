# REPORT A-TI0b: 관리자 앱 팝빌 설정 보안 (엔드포인트·system-config 가드·보안확인창)

## 1. 개요 및 항목별 결과
- **할 일 5**: `POST /api/admin/popbill/credentials` 구현 완료 (`route.ts`, `route.test.ts` 35개 테스트 통과)
  - superAdmin 및 5분 이내 2차 인증(step-up) 검증
  - AES-256-GCM 암호화 모듈 연동(`encryptSecret`), 버전 키링 관리
  - Firestore 트랜잭션(`adminDb.runTransaction`) 내에서 `checkLiveTransition` 검증 및 평문 `popbill_auth_key` 삭제(`FieldValue.delete()`)
  - 민감 정보(SecretKey, 봉투 등) 응답·감사로그 누출 원천 차단
- **할 일 6**: `POST /api/admin/popbill/webhook-token/rotate` 구현 완료 (`route.ts`, `route.test.ts` 9개 테스트 통과)
  - superAdmin + step-up 필수
  - 32바이트 crypto.randomBytes 평문 토큰 생성 및 sha256 해시값만 Firestore에 저장
  - 응답 `Cache-Control: no-store` 및 유일한 평문 토큰/경로 반환
- **할 일 7**: `POST /api/admin/popbill/webhook-enabled` 구현 완료 (`route.ts`, `route.test.ts` 9개, `route.gate.test.ts` 2개 테스트 통과)
  - enable: superAdmin + step-up 필수, `WEBHOOK_GATE_RESULT !== 'NONE'` 검증(미충족 시 409 `WEBHOOK_GATE_NOT_PASSED`)
  - disable: superAdmin 필수 (step-up 불필요), `popbill_webhook_enabled: false`
- **할 일 8**: `GET /api/admin/popbill/status` 구현 완료 (`route.ts`, `route.test.ts` 5개 테스트 통과)
  - 일반 관리자 조회 허용, 속도 제한 없음
  - `{ has_link_id, has_secret, mode, webhook_enabled }` 정확히 4개 필드만 노출, 비밀/해시 누출 0
- **할 일 9**: `src/app/api/admin/system-config/route.ts` 팝빌 키 차단 가드 추가
  - `popbill_` 로 시작하는 모든 키 및 `clearFields` 시도 시 400 `USE_POPBILL_ENDPOINT` 차단
  - `route.popbill.test.ts` 18개 테스트 통과
- **할 일 11**: `src/components/auth/StepUpDialog.tsx` 구현 완료
  - 표시 컴포넌트(`StepUpDialogView`)와 로직 컨테이너(`StepUpDialog`) 분리
  - 정적 마크업에 `value=` 속성 박히지 않음 검증 (`StepUpDialog.test.tsx` 6개 테스트 통과)

## 2. 골든 벡터 (Golden Vectors)
고객 앱(TI-2)과의 AES-256-GCM 바이트 호환성 검증을 위한 골든 벡터 문자열:
- **GOLDEN_V1**: `v1.AAECAwQFBgcICQoL.vz2nZxKTjwdLCPuqchzNzw.7ojt0dBbXYZ2FfJgAkPDaR4`
- **GOLDEN_V2**: `v2.AAECAwQFBgcICQoL.IUmbq6d6FedP-D4ZIiOMew.ibx2J_SDUSmcEaIMg9E-X48`

## 3. verifyAdmin.ts 미수정 근거
- `src/lib/auth/verifyAdmin.ts`:
  - 18행: `AdminSession.authTime?: number;` (초 단위 유닉스 타임스탬프)
  - 115행: `authTime: decodedToken.auth_time` 세션 주입
  - 116행: `mfa: evaluateAdminMfa(claims, decodedToken.auth_time, nowSec)`
- `src/lib/auth/adminMfaPolicy.ts`:
  - 64~69행: `mfa_enabled === true` 이면서 `admin_mfa_auth_time === auth_time` 일 때만 `outcome === 'ok'`
- 따라서 `session.mfa?.outcome === 'ok'`는 등록 상태와 토큰 클레임 일치를 이미 완전히 보증하므로, `verifyAdmin.ts`에 별도 필드를 노출하지 않고 `isStepUpFresh`(`src/lib/auth/stepUp.ts`)를 구현하는 것으로 계약 조건을 충족함.

## 4. system-config/route.ts 줄 수 변화
- 수정 전: 190줄
- 수정 후: 193줄 (+3줄, 200줄 미만 기준선 완벽 충족)

## 5. 검증 (Verify) 실행 결과 요약
- `npx tsc --noEmit`: 0 오류 (Exit Code 0)
- `npx vitest run src/lib src/app/api/admin src/components/auth`: 96개 테스트 파일, 750개 테스트 통과 (Exit Code 0)
- `node scripts/harness/line-guard.mjs`: 현재 200줄 초과 파일 개수 25개 (기준선 26개 이하, Exit Code 0)
- `node scripts/harness/kst-guard.mjs`: PASS (Exit Code 0)
- `git diff --quiet HEAD -- src/lib/auth/verifyAdmin.ts`: 변경 0 (Exit Code 0)
- `git diff -U0 HEAD -- '*.test.ts' '*.test.tsx'`: 기존 expect 삭제 0 (Exit Code 0)
- `grep -rn "iv:" src/app/api/admin/popbill`: 0건 (Exit Code 0)

### Verify 끝 10줄 (Vitest run 요약)
```
 Test Files  96 passed (96)
      Tests  750 passed (750)
   Start at  18:06:15
   Duration  6.92s (transform 7.10s, setup 0ms, import 41.97s, tests 7.00s, environment 18ms)
```
