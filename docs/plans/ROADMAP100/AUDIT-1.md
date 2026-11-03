---
intent: AUDIT-1 — 금고 전체검수(10-22) 미해결 항목 중 코드로 재확인된 것 — 정지계정·헬스 노출·가짜 수치·하드코딩 기본값 등
risk: high
owns:
  - "src/lib/api-auth.ts"
  - "src/lib/api-auth*.test.ts"
  - "src/lib/accessGate.ts"
  - "src/app/api/health/route.ts"
  - "src/app/api/health/*.test.ts"
  - "src/hooks/*ustomDashboard*"
  - "src/components/dashboard/custom/**"
  - "src/app/api/dashboard/stats/**"
  - "src/app/api/billing/refund-requests/**"
  - "src/lib/rateLimit.ts"
  - "src/lib/rateLimit*.test.ts"
  - "src/data/erpModules/**"
  - "src/app/api/logistics/pipeline/**"
  - "src/lib/scm/docOcr.ts"
  - "src/lib/scm/lotTracker.ts"
  - "src/locales/ko.json"
  - "scripts/harness/baseline.json"
  - REPORT_AUDIT-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — useEffect/useCallback 의존성에 넣지 마라(무한 재조회). 필요하면 useRef"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "새 t('한글') 키는 ko.json 에만 넣는다(en·ja·zh 번역은 맨 마지막 I18N-FINAL 에서 한 번에 — 사장님 지시 2026-11-03). t(`템플릿`) 금지 → t('…{n}…').replace('{n}', v)"
  - "i18n 검사기는 .tsx 의 정규식 >\\s*[^<{]*[가-힣] 를 하드코딩으로 센다 — 새 .tsx 에서 '=> void;' 바로 뒤에 한글 주석 금지(interface 위로)"
  - "companyCode·userId·createdAt·updatedAt 식별자는 린트 경고(경고 0 규칙)"
open:
  - none
---

# AUDIT-1 — 금고 전체검수(10-22) 미해결 항목 중 코드로 재확인된 것 — 정지계정·헬스 노출·가짜 수치·하드코딩 기본값 등

## 근거 — 클로드가 2026-11-03 코드로 다시 확인한 것만 (금고 `01_COBIL-ONE/코빌원_전체검수_20261022.md` §2-2~2-4)
| # | 문제 | 확인 결과 | 할 일 |
|---|---|---|---|
| 1 | **정지·비활성 계정이 유효 토큰으로 API 사용 가능?** | `src/lib/api-auth.ts` 에 disabled/suspend 검사 0건 | `verifyUser` 에서 Users 문서의 정지 상태 필드(회사·사용자 문서에서 실제 필드명을 grep 으로 확인: `is_approved`, `status`, `disabled` 등)가 정지면 403 `ACCOUNT_SUSPENDED`. 이미 다른 계층(Firebase Auth disabled)에서 막히면 그 근거를 REPORT 에 적고 시험만 추가 |
| 2 | `/api/health` 가 메모리·환경을 무인증 노출 | `memoryUsage`·`process.env` 등 7곳 | 무인증 응답은 `{status:'ok'}` 만. 상세는 `CRON_SECRET`(기존 `isAuthorizedCron`) 있을 때만 |
| 3 | 커스텀 대시보드 진행률 없으면 **가짜 65%**, "전체" 건수가 `limit()` 건수 | `65` 하드코딩 1곳 | 진행률 없으면 "—"(t 키), 건수는 "최근 N건" 으로 문구 정정 또는 count() 집계 |
| 4 | `dashboard/stats` 의 finance·scm·hr·collab 이 늘 "0" | 확인 필요 | 실제 집계가 없으면 필드를 빼고 화면에서 카드 숨김(가짜 0 금지) |
| 5 | 환불요청 레이트리밋이 **인메모리 Map** — 서버리스에선 인스턴스마다 따로라 무의미 | `refund-requests/route.ts` `new Map` 1곳 | 기존 `checkRateLimit`(Upstash) 로 교체 |
| 6 | `rateLimit.ts` 가 Upstash env 없으면 인메모리 폴백 | 폴백 5곳 | 운영(`VERCEL_ENV=production`)에서 env 없으면 **로그 경고 + 보수적 거부(fail-closed)** 로. 개발은 현행 유지 |
| 7 | 공지 게시판(`/board/notice`) 사이드바 메뉴 없음 | 메뉴 데이터에 0건 | `src/data/erpModules/` 협업 그룹에 추가 + 메뉴 시험 갱신 |
| 8 | 고아 코드: `api/logistics/pipeline`(409 스텁), `lib/scm/docOcr.ts`·`lib/scm/lotTracker.ts`(사용처 0) | 확인됨 | 삭제(시험도 같이). 삭제 전 `grep -rn` 으로 사용처 0 재확인 |

## 이 계약에서 하지 않는 것 (별도 결정 필요 — REPORT 끝에 그대로 옮겨 적기)
- 출퇴근 서버 GPS 검증(정책 결정), CSP Report-Only → 강제(SEC-5R 이후), 바코드 시리얼 덮어쓰기·용량 가드(SEC12 #10 이 다룸), UTC 날짜 65곳(kst-guard 래칫이 관리 — 별도 KST-2 계약), 안전재고 기본값 10 하드코딩 2곳(회사 설정화 여부 결정 필요).

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix: AUDIT-1 정지계정 토큰 차단·헬스 정보 노출 축소·대시보드 가짜 진행률/0 제거·인메모리 레이트리밋 교체·공지 메뉴·고아 코드 정리`
