---
intent: EDI-1 — EDI 연동센터 상태를 실제 설정대로 표시 + VAN 전송 가짜(MOCK) 차단
risk: medium
owns:
  - "src/lib/integrations/integrationStatus.ts"
  - "src/lib/integrations/integrationStatus.test.ts"
  - "src/app/api/settings/integrations/route.ts"
  - "src/app/api/settings/integrations/route.test.ts"
  - "src/services/scm/edi/outboundSend.ts"
  - "src/services/scm/edi/outboundSend*.test.ts"
  - "src/components/settings/tabs/IntegrationCenterCard.tsx"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "scripts/harness/baseline.json"
  - REPORT_EDI-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/lib/integrations src/app/api/settings/integrations src/services/scm/edi src/components/settings/tabs && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run src/lib/integrations src/app/api/settings/integrations src/services/scm/edi
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — useEffect/useCallback 의존성에 넣지 마라(무한 재조회). 필요하면 useRef"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "새 t('한글') 키는 ko·en·ja·zh 4개 json 모두에 넣는다. t(`템플릿`) 금지 → t('…{n}…').replace('{n}', v)"
  - "i18n 검사기는 .tsx 의 정규식 >\\s*[^<{]*[가-힣] 를 하드코딩으로 센다 — 새 .tsx 에서 '=> void;' 바로 뒤에 한글 주석 금지(interface 위로)"
  - "companyCode·userId·createdAt·updatedAt 식별자는 린트 경고(경고 0 규칙)"
open:
  - none
---

# EDI-1 — EDI 연동센터 상태를 실제 설정대로 표시 + VAN 전송 가짜(MOCK) 차단

## 근거 (클로드 조사)
- EDI **SFTP 자동전송은 이미 구현**: `src/services/scm/edi/outboundSend.ts` → `relayClient.ts`(HMAC 서명 중계, 허용 호스트 검사), 관리자 키 `system_config/global_apis.edi_relay_enabled / edi_relay_url / edi_relay_hmac_secret`.
- 그런데 연동센터 표시는 늘 `edi: MANUAL '포털 양식'`(`integrationStatus.ts` 고정값) — 켜져 있어도 수동으로 보인다.
- **VAN 전송은 가짜**: `transport === 'VAN'` 이면 실제 전송 없이 `sentVia: 'VAN_MOCK'`, `status: 'SENT', mock: true` 를 돌려준다(outboundSend.ts:150~187). 운영에서 고객이 "보냄"으로 오해한다 — feature-flag 규칙 위반.

## 할 일
1. `integrationStatus.ts` 입력에 `ediRelayEnabled`, `ediSftpPartners`(활성 SFTP 거래처 수) 추가 → relay 켜짐+거래처≥1 `CONNECTED '중계 서버 자동 전송'`, relay 켜짐+0 `NOT_CONNECTED '거래처 등록 필요'`, 꺼짐 `MANUAL '포털 양식'`. 라우트에서 값 채우기(기존 읽기 패턴 따라).
2. VAN: 운영 서버(`isProductionServer` 류 — 세금계산서 providerFactory 가 쓰는 판정과 같은 함수를 찾아 재사용)에서는 `VAN` 전송을 **409 `VAN_NOT_AVAILABLE`** 로 거부, 개발·시험에서만 기존 MOCK 유지. 화면은 그 코드를 "VAN 연동 준비 중 — 포털 양식으로 내보내 주세요" 로.
3. 시험: 상태 3갈래, 운영 VAN 409, 비운영 VAN MOCK 그대로.
- 실제 VAN 사업자 연동은 **open — 사장님이 VAN 사업자(예: KTNET·한국무역정보통신·LG U+ 등)를 정해야 설계 가능**. 이 계약에서 하지 않는다.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix(edi): EDI-1 연동센터 EDI 상태를 중계 설정대로 표시, 운영에서 VAN 가짜 전송 차단(VAN_NOT_AVAILABLE)`
