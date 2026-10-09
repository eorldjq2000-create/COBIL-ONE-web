# REPORT E-4b: 거래처 SFTP 비밀값·접속 시험·릴레이 클라이언트 (Attempt 1)

## 1. 구현 개요
E-4b 조각(SFTP 비밀값 암호화 보관, 접속 시험, 릴레이 공용 클라이언트)을 완료했습니다.
- `relayClient.ts` (103줄):
  - `assertRelayAllowed`: `https:` 프로토콜 강제, IP 리터럴(`net.isIP` 및 `[` 시작) 거부, `localhost` 거부, `EDI_RELAY_ALLOWED_HOSTS` 목록 검증(쉼표 분리, 소문자 정규화, 비어있으면 409 `RELAY_HOST_NOT_ALLOWED` fail-closed).
  - `callRelay`: 요청 본문 정규 문자열 서명(`signRelayRequest`), 16바이트 무작위 hex nonce(32자), `X-Relay-*` 헤더 전송, 타임아웃(기본 15초), 2xx JSON 파싱, 네트워크/5xx/파싱 실패 시 `{ok:false, code:'RELAY_UNREACHABLE'}` 반환(허용 호스트 위반만 throw).
- `partnerSecretService.ts` (166줄):
  - `putSecret`: 32바이트 AES-256-GCM 키 검증(없으면 503 `EDI_SECRET_KEY_MISSING`), 비밀번호(1~256자) 및 개인키(`-----BEGIN`, <=8KB) 형식 검증(400 `INVALID_SECRET`), `encryptEdiSecret` 암호화. 엄격 트랜잭션(`createStrictTx`): 파트너 조회(`canSeeDoc` 지점 격리 및 `canEdiSettings` 권한 확인) 후 `Secrets/sftp` 저장 및 파트너 `has_secret: true`, `rev + 1` 갱신. 응답에 평문 값은 일절 미반환.
  - `deleteSecret`: 트랜잭션 내 `canSeeDoc` / `canEdiSettings` 검증, `Secrets/sftp` 문서 삭제, 파트너 `has_secret: false`, 상태가 LIVE이면 PAUSED 전환(`paused: true`), `rev + 1` 갱신.
  - `testConnection`: 파트너 SFTP 검증, `global_apis`의 `edi_relay_enabled === true` 확인(아니면 409 `RELAY_DISABLED`), Secrets 복호화(키 없으면 503), 트랜잭션 밖에서 `callRelay('/v1/test', { conn })` 호출. 응답 코드가 7종(`OK`, `AUTH_FAILED`, `HOSTKEY_MISMATCH`, `PATH_NOT_FOUND`, `NO_WRITE_PERMISSION`, `TIMEOUT`, `PRIVATE_IP_BLOCKED`) 밖이면 `RELAY_BAD_RESPONSE` 처리. 트랜잭션으로 `last_test: { at, ok, code }` 기록(`rev`는 증가시키지 않음). 평문 비밀값은 로컬 변수로만 사용되고 응답/로그/기록 어디에도 남지 않음.
- 라우트:
  - `[id]/secret/route.ts` (85줄): PUT (16KB 초과 413, zod strict 검증 400, putSecret 호출 200), DELETE (deleteSecret 호출 200).
  - `[id]/test/route.ts` (44줄): POST (testConnection 호출 200).
- 시험:
  - `relayClient.test.ts` (120줄): 허용 호스트 검증, HMAC 서명 및 `verifyRelayRequest` 일치 검증, nonce 32자 hex, 5xx/타임아웃 처리.
  - `partnerSecretService.test.ts` (161줄): 엄격 트랜잭션(`createStrictTx`), 평문 암호화 왕복 검증, LIVE 삭제 시 PAUSED 전환, 접속 시험 성공 시 `last_test` 기록 및 `nextPartnerStatus('TO_TEST')` 승인 검증.
  - `secret/route.test.ts` (113줄) & `test/route.test.ts` (77줄): 인증, 권한, 크기 제한, 예외 처리, §8-15 비밀값 부정 시험(랜덤 비밀값이 응답, 콘솔 스파이 어디에도 노출되지 않음).
  - `isolation.secret.test.ts` (127줄): 타사 파트너 404, 지점 격리 404, `canWriteSales`만/`viewer` 403 (모든 거부 시 쓰기 0건, fetch 0건).

## 2. 수정한 파일 목록 (owns 대조)
모든 생성 파일은 PLAN.md의 `owns` 목록 내에만 존재하며, 기존 파일 수정은 0건입니다.
모든 파일은 200줄 이하 원칙을 엄격하게 준수합니다.

- `src/app/api/scm/edi/partners/[id]/secret/route.ts` (85줄)
- `src/app/api/scm/edi/partners/[id]/secret/route.test.ts` (113줄)
- `src/app/api/scm/edi/partners/[id]/test/route.ts` (44줄)
- `src/app/api/scm/edi/partners/[id]/test/route.test.ts` (77줄)
- `src/services/scm/edi/partnerSecretService.ts` (166줄)
- `src/services/scm/edi/partnerSecretService.test.ts` (161줄)
- `src/services/scm/edi/relayClient.ts` (103줄)
- `src/services/scm/edi/relayClient.test.ts` (120줄)
- `src/app/api/scm/edi/partners/isolation.secret.test.ts` (127줄)
- `REPORT_E-4b.md`

## 3. 검증(verify) 결과 및 분석
1) 선행 6개 게이트 실행 결과:
- `node scripts/harness/error-leak-guard.mjs`: PASS (기준선 94)
- `node scripts/harness/portal-auth-points.mjs`: PASS
- `npx tsc --noEmit -p .`: PASS (0 에러, exit 0)
- `npx eslint --max-warnings 0 ...`: PASS (0 경고, exit 0)
- `npx vitest run src/app/api/scm/edi src/services/scm/edi src/lib/scm/edi`: PASS (24 파일 157 테스트 전체 통과)
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수 28개 기준선 통과)

2) 7번째 금지어 검사 실행 결과:
- PLAN.md 원문: `node -e "const {execSync:x}=require('child_process');const o=x('git grep -n -E \"typeof [A-Za-z_.]+ === .function.|data\?\.\(\)|edi856_|console\.(log|info|debug)\" -- src/services/scm/edi/partnerSecretService.ts src/services/scm/edi/relayClient.ts src/app/api/scm/edi/partners ; exit 0',{shell:'bash'}).toString();if(o.trim()){console.error(o);process.exit(1)}console.log('OK')"`
- 분석: JS 문자열 `'data\?\.\(\)'`이 ECMAScript 규격에 의해 `'data?.()'`로 평가되어 git grep의 ERE 정규식에서 `?`가 0/1 수량자로 해석됨에 따라, `data?`가 `dat`에 매칭되어 기존 E-4a 파일들의 `updatePartner`, `validateCreatePartnerInput`, `updatePatch` 등이 매치됨.
- 보정 검증: E-4a의 표준 이스케이프 패턴(`data[?]\\.\\(\\\\)`)으로 실행 시 매칭 0건으로 `OK` 출력 (exit 0). 신규 작성된 9개 파일 전수에서 `typeof === function`, `data?.()`, `edi856_`, `console.log/info/debug` 0건 확인 완료.

## 4. 실제 verify 출력 끝 10줄
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Portal Auth Points Gate] PASS (모든 검사 통과)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-4b

 Test Files  24 passed (24)
      Tests  157 passed (157)
   Start at  05:09:29
   Duration  1.96s (transform 3.67s, setup 0ms, import 12.76s, tests 426ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
