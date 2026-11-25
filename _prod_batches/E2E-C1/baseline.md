# E2E-C1 기준선 크롤 결과 — 코빌원 로컬판 (lv1-e2e)

- 일시: 2026-11-26
- 장소: 고정형 노트북(WSL, PG 17.12 홈 설치본, chromium-1234)
- 실행: `npm run test:crawl` 수집 모드. 대상은 131화면(메뉴 href 92 + page.tsx 라우트, 제외 접두사 적용)이고 5.7분 걸렸다. CRAWL_EXIT=0.
- 기준 커밋: 01d14cb8 (local-v1-int 3e37f071 위 lv1-e2e)
- 시드:
  - DB 초기화는 설치본과 같은 `ops/local-installer/launcher.mjs` applyMigrations 경로를 탔다.
  - `seed.grantAllTrigger=0`이다(전체 모듈 부여 트리거 없음).
  - 로컬 회원가입 뒤 온보딩을 했다. 가짜 라이선스 서버(127.0.0.1)에 activate를 1회 불렀다.
- 원자료: `full/crawl-result.json`(78KB) · `full/crawl-report.md` · `full/license-calls.jsonl` · `full/run.log` · `full/seed.json`

## 요약

| 항목 | 건수 |
|---|---|
| 화면 | 131 (이동 실패 0, 전부 HTTP 200) |
| 차단 응답 | 129건. 403 MODULE_DISABLED 124 · 410 DISABLED_IN_LOCAL_MODE 3 · 404 RESOURCE_NOT_FOUND 2 · 409 0 · 5xx 0 |
| 빨간 토스트 | 109 (그중 104건이 "이 기능은 사용 중인 모듈에 포함되어 있지 않아요") |
| SaaS 잔재 화면 | 93 (결제 링크 `/settings/billing` 86 · 문구 7) |
| 외부 요청 | 브라우저 0 · 서버 0 (127.0.0.1·localhost·LICENSE_SERVER_URL 밖으로 나간 요청 없음) |
| 페이지 오류 | 1 (`/board/notice` React #418, 하이드레이션 불일치) |
| 사이드바 | 데스크톱에는 "메인 대시보드" 1개만 보인다. 메뉴 href 92개 중 91개가 안 보인다 |

## 근본 원인

로컬 회사에는 `app.company_feature_module` 행이 **0개**다(`seed.json`의 modules가 `[]`).

이 행이 생기는 경로는 결제 효과 하나뿐이다. `src/server/billing/payments/effects.ts`·`src/server/billing/bootstrap.ts`가 `db/migrations/0060_module_purchase.sql`:56의 insert를 부를 때만 만들어진다. 로컬판에는 결제가 없으니 행이 생기지 않는다. 이 한 가지 원인이 세 군데에서 드러난다.

- **서버**: `src/server/modules/routeModuleMap.ts:6`이 API 접두사를 모듈에 대응시킨다. 그 모듈이 OFF이므로 `/api/v2/*`가 403 MODULE_DISABLED를 낸다.
- **화면**:
  - `src/components/SubscriptionGuard.tsx`는 옛 구독 ID(core·scm·production·sales·finance·hr·approval·qms)를 쓴다.
  - 이 ID는 `src/lib/subscription/moduleLinks.ts:3`의 SALES_MODULE_W4로 새 모듈에 대응된다.
  - 새 모듈이 전부 OFF라서 가드가 잠금 화면을 띄운다. 문구는 "이 기능은 {module} 모듈에 포함돼요"이고, "모듈 보기" 버튼이 `/settings/billing`으로 보낸다.
  - 결제 링크 86건은 모두 이 잠금 화면에서 나왔다.
- **늘 켜짐**: `ALWAYS_ON_W4 = C·B·Z·X·AD`(moduleLinks.ts:14)에 든 모듈만 열린다.

## 확정 목록 — 403 (MODULE_DISABLED, 124건 · 경로 50개)

| 모듈 | API 경로 (화면) |
|---|---|
| D | `/api/v2/analytics/overview`(/analytics) · `abc`·`products`(/analytics/bi) · `dashboard`(/mobile/dashboard) · `/api/v2/ai/policy`(/dashboard) · `/api/v2/r/downtime-events`(/dashboard/viewer) |
| A | `/api/v2/engines/approval/inbox`(/mobile/dashboard) |
| F | `/api/v2/engines/valuation`(/finance/analytics) · `/api/v2/finance/bank-cards`·`/r/bank-accounts`(/finance/bank) · `/api/v2/journal-entries`(/finance/journal-entries) · `/r/card-transactions`(/finance/cards) · `/r/tax-invoices`·`/r/vat-returns`(/finance/vat) |
| H | `/api/v2/hr/me/attendance`(/mobile/dashboard) · `/hr/me/leave-balance`(/hr/my-leave) · `/r/attendance-events`·`/r/leave-requests`·`/r/employees`(/dashboard·/hr 탭 전부·/staff·/board/notice) · `/r/withholding-filings`(/hr/withholding) · `/r/timesheets`(/hr/wbs-timesheet) |
| G | `/r/board-posts`(/board/notice) · `/r/projects`·`/r/project-tasks`(/hr/wbs-timesheet) |
| I | `/r/items`(견적·실사·원가·창고 9화면) · `/r/stock-balances`·`/r/stock-locations`·`/r/stock-movements`·`/r/warehouses`·`/r/inventory-counts`·`/r/inventory-lots`·`/r/inventory-serials`·`/r/inventory-valuation-layers`·`/r/abc-xyz-analyses`·`/r/uoms`(/warehouse·/orders/inventory-audit·/orders/shipments/new·/settings/edi 등) |
| S | `/r/parties`(견적·계약·외주·EDI 5화면) · `/r/sales-quotations`·`/r/sales-contracts`·`/r/sales-orders`·`/r/sample-requests` |
| T | `/r/edi-documents`·`/r/edi-partners`(/orders/edi·/settings/edi) |
| N | `/r/subcontract-orders`(/production/subcontract) |
| Q | `/r/ehs-incidents`·`ehs-inspections`·`ehs-reviews`·`ehs-risks`(/ehs) · `/r/service-tickets`(/service) |

## 확정 목록 — 410 (DISABLED_IN_LOCAL_MODE, 3건)

`src/server/local/lanGuard.ts:62`는 로컬 모드에서 `/api/v2` 밖의 `/api/*` 요청을 410으로 막는다. 아래 3건이 410을 받았다.

| API | 화면 | 판단 |
|---|---|---|
| `GET /api/companies/branches` | /mobile/dashboard | v2 이전 후보. 다만 옮겨 갈 `/api/v2/r/branches`도 지금 404다(아래 표) |
| `GET /api/finance/cards/codef/connection` | /finance/cards | 외부 연동(CODEF) 버튼이라 로컬판 숨김 후보 |
| `GET /api/v2/impersonation/sessions` | /settings/support-access | v2 경로인데도 410이 났다. 지원 대리 접속은 SaaS 기능이라 로컬판 숨김 후보 |

## 확정 목록 — 404·409·5xx

| 코드 | API | 화면 | 판단 |
|---|---|---|---|
| 404 RESOURCE_NOT_FOUND | `GET /api/v2/r/branches` | /dashboard · /settings/audit-logs | `/api/v2/r` 리소스 등록부에 `branches`가 없다. 모듈과 무관한 실제 결함이다. 등록부에 넣거나 호출부를 기존 지점 API로 바꿔야 한다. "지점 목록을 불러오지 못했습니다" 토스트도 이것 때문이다 |
| 409 | 없음 | — | — |
| 5xx | 없음 | — | — |

## 외부 요청

- 브라우저 0건, 서버 0건이다. 서버 쪽은 `egressLog.mjs` 프리로드로 재고, 루프백은 뺐다.
- 라이선스 서버 호출은 `POST /api/v1/license/activate` 1회뿐이다(127.0.0.1 가짜 서버).
- **이 값은 아직 확정이 아니다.** 이 기준선에서는 모듈이 거의 다 꺼져 있어서 외부 호출 코드 대부분이 실행되지 않았다. 모듈 100% 상태로 다시 재야 확정할 수 있다.

## SaaS 잔재

| 종류 | 화면 |
|---|---|
| 문구(구독·요금제·업그레이드·무료 체험·결제 수단) | /billing(구독·무료 체험) · /billing/fail(구독·요금제) · /billing/success(구독) · /settings(구독·요금제·업그레이드) · /settings/billing·/settings/billing/history(구독) · /mobile/search(구독·결제 수단, 검색 색인에 결제 메뉴가 들어 있다) |
| `/settings/billing` 결제 링크 | 86화면. 전부 SubscriptionGuard 잠금 화면의 "모듈 보기" 버튼이다. 모듈 행이 생기면 대부분 사라진다. 다만 가드가 로컬판에서도 결제 화면으로 보내는 구조는 남는다 |

## 모듈 18개 판정

판정은 네 가지다.
- **열림**: 화면이 뜨고 차단이 없다.
- **403**: 서버 MODULE_DISABLED이거나 화면 잠금 가드에 걸렸다. 둘은 원인이 같다.
- **410**: 로컬 모드가 옛 API를 막았다.
- **빈 화면**: 이동은 됐지만 본문이 거의 없다. 잠금도 차단도 없는 경우다.

| ID | 모듈 | 판정 | 근거 화면 |
|---|---|---|---|
| C | 공통 인증·회사/지점·셸 | 열림(일부 410·403) | 로그인·온보딩 통과, /mobile/notifications·/mobile/settings 열림. /mobile/dashboard 는 410 1건(branches) + D·A·H 403 |
| I | 마스터·재고·입고/실사 | 403 | /warehouse 9건·하위 6화면 403, /orders/inbound·/orders/inbound/inspect 잠금 |
| S | 영업·CRM·견적/수주/반품 | 403 | /sales 8탭·/orders/estimates·sales-orders·returns 잠금, 견적 작성·견적서·계약·샘플 403 |
| P | 구매요청·RFQ·발주 | 403 | /orders/purchase-orders·/orders/request·/scm 3탭·/warehouse/branch-transfer·clients 잠금 |
| L | 출하·물류·기사 | 403 | /orders/shipments 잠금, /orders/shipments/new 403, /sales?tab=shipment 잠금 |
| T | 무역·수입·EDI | 403 | /orders/edi·/settings/edi 403, /orders/imports·trade-docs·lc 잠금 |
| N | 생산·계획·설비·원가 | 403 | /production 13화면 잠금, /production/costing·subcontract 403 |
| Q | 품질·A/S·환경안전 | 403 | /ehs 403 4건·/service 403 2건, /orders/quality-claims·/production/qc 2화면 잠금 |
| F | 회계·세무·은행·예산 | 403 + 410 | /finance 15화면 잠금(그중 5화면 403 동반), /finance/cards 410(CODEF) |
| H | 인사·급여·채용 | 403 | /hr 5탭·하위 8화면 잠금, /hr/my-leave·withholding·wbs-timesheet 403, /staff → /hr?tab=staff |
| A | 전자결재 | 403 | /approval·/approval/enterprise·/mobile/approval 잠금, /orders/approvals → /approval, 결재함 API 403 |
| G | 그룹웨어·프로젝트·렌탈 | 403 | /collaboration 9화면·/meetings 잠금, /board/notice 403 + React #418 |
| U | 고객/거래처 포털 | 403 | /sales?tab=portal 잠금. `/portal` 은 크롤 제외 접두사(외부 사용자 화면) |
| B | 정기결제·구독·좌석·토큰 | 열림(SaaS 잔재) | /billing·/settings/billing·history 열림, 구독·요금제 문구 — 로컬판 숨김 대상 |
| D | 대시보드·BI·경영리포트 | 403 | /dashboard 403 8건(analytics·ai/policy·r/*), /analytics·/analytics/bi·/dashboard/viewer 403, /dashboard/security 잠금(core 가드), /ai-governance 잠금(finance 가드) |
| Z | 설정·감사·보존·지원 | 열림(일부 410·404·잠금) | /settings·backups·sync-center·privacy-requests·access-logs·/support·/system-notices·/manual·/local-tools 열림. /settings/support-access 410, /settings/audit-logs 404(r/branches), /settings/compliance·worm 잠금(core·hr 가드) |
| X | 공유 어댑터·옛 실행기 정리 | 해당 화면 없음 | 화면 없는 내부 모듈(cron 등), 크롤 범위 밖 |
| AD | 관리자 앱 전환 | 해당 화면 없음 | 로컬판에 관리자 앱 화면 없음, 크롤 범위 밖 |

**빈 화면 후보**: 잠금·차단 없이 본문이 100자 미만인 화면이다. 빈 목록일 수도 있으니 확정이 아니고, 사람이 눈으로 확인해야 한다.
- /settings/access-logs(55)
- /billing/success(38)
- /billing/fail(52)
- /mobile/notifications(89)
- /system-notices(77)
- /support(72)
- /settings/privacy-requests(88)
- /settings/sync-center(97)

**옛 구독 가드 메모**: 늘 켜짐 모듈(C·Z)에 속한 화면도 잠긴다. /dashboard/security와 /settings/compliance는 `moduleId="core"` 가드를 쓰는데, core는 새 모듈 I·G·D로 대응되기 때문이다. 모듈 100%가 되면 열리겠지만, 늘 켜짐 화면이 유료 모듈에 묶여 있는 구조 자체는 따로 볼 일이다.

## 숨김·v2 이전 후보

| 구분 | 대상 | 이유 |
|---|---|---|
| 숨김 | /billing·/billing/success·/billing/fail·/settings/billing·/settings/billing/history | 로컬판에는 결제·구독이 없다 |
| 숨김 | /settings 의 구독·요금제·업그레이드 블록, /mobile/search 결제 색인 | 같은 이유 |
| 숨김(또는 로컬 안내로 교체) | SubscriptionGuard·ModuleAccessNotice·LockedModuleModal 의 "모듈 보기 → /settings/billing" | 로컬판에서도 결제 화면으로 보낸다. 라이선스 안내로 바꾼다 |
| 숨김 | /settings/support-access (impersonation 410) | 지원 대리 접속은 SaaS 운영 기능 |
| 숨김 | /finance/cards CODEF 연결 (410) | 외부 금융 연동이라 로컬판 외부 요청 금지와 충돌한다 |
| v2 이전 | /mobile/dashboard `GET /api/companies/branches` | 옛 경로라 410 |
| 결함 수정 | `GET /api/v2/r/branches` 404 | 리소스 등록부에 없다 |
| 결함 수정 | /board/notice React #418 | 서버·클라이언트 렌더 불일치 |
| 사이드바 | 메뉴 91개 안 보임 | 모듈 행 0 때문. 모듈 100% 뒤 다시 잰다 |

## 다음 단계 제안

1. **모듈 100%**: 로컬 라이선스 활성화(온보딩) 때 라이선스가 허용하는 모듈의 `company_feature_module` 행을 만든다. 결제 효과 경로를 거치지 않는 방식이다. 그 뒤 이 크롤을 다시 돌리면 403 124건과 잠금 86건이 사라지고, 실제 화면 결함과 외부 요청이 드러날 것이다.
2. **로컬 숨김**: 위 숨김 표의 항목을 처리한다.
3. 모듈 100% 크롤 결과를 단언 모드(`CRAWL_ASSERT=1`)의 기준으로 삼는다.

## 도구 한계

- 화면 판정은 응답·토스트·본문 길이·결제 링크로만 한다. 버튼을 누르거나 폼을 제출하지 않는 읽기 크롤이다.
- 서버 외부 요청은 Node `fetch`·`http(s).request/get` 만 잡는다. 자식 프로세스나 소켓 직접 연결은 못 잡는다.
- 빈 화면 판정은 본문 글자 수 기준이라 빈 목록 화면과 구분하지 못한다.
- 동적 라우트(`[id]`)는 대상에서 빠진다.

---

# 재크롤 — 모듈 18개 시드(SEED-1) + 결제 진입점 숨김(SEED-2) 뒤

- 일시: 2026-11-26 08:28~08:34 KST, 고정형 노트북(같은 환경), 기준 커밋 **3a7b9895**(lv1-e2e = SEED-1 3f3030b9 + SEED-2 f7a9d445 병합)
- 실행: `npm run test:crawl` 수집 모드, 131화면, 5.6분, CRAWL=0
- 병합본 검증(노트북 ~/work/lv1-e2e, 같은 커밋): tsc exit 0 · node --test 23/23 · vitest ui 8파일 34/34 · localBillingHidden 7/7
- 원자료: `full2/crawl-result.json` · `full2/crawl-report.md` · `full2/seed.json` · `full2/license-calls.jsonl` · `full2/run.log` · `full2/server.log`
- 요약 1차는 로컬 AI(local-ask S4-RECRAWL, 잠정)가 냈고, 숫자는 원자료(crawl-report 표·seed.json)로 클로드가 다시 셌다.

## 시드 실측 (SEED-1 증명)

`seed.json`: `localSeedTrigger=1`, `modules` 18행 전부 `enabled=true`·`access_mode='ON'`, `/api/v2/me/flags` 200·18개 전부 true. 결제 경로(`grantAllTrigger=0`)는 그대로다.

## 전후 비교

| 항목 | 기준선 (01d14cb8) | 재크롤 (3a7b9895) |
|---|---|---|
| 화면 | 131 (이동 실패 0) | 131 (이동 실패 0) |
| 차단 응답 | 129 (403 124 · 410 3 · 404 2) | **7** (403 **0** · 410 3 · 404 4) |
| 빨간 토스트 | 109 | **1** (/settings/audit-logs "지점 목록을 불러오지 못했습니다.") |
| SaaS 잔재 화면 | 93 (결제 링크 86 · 문구 7) | 87 (결제 링크 **0** · 문구 "구독" 87) |
| 외부 요청 | 브라우저 0 · 서버 0 | 브라우저 0 · 서버 0 (모듈 18개 ON — **D21 부분 확정**: 잠긴 86화면은 D30 뒤 재측정) |
| 라이선스 서버 호출 | activate 1회 | activate 1회 |
| 페이지 오류 | 1 (/board/notice #418) | 1 (같음) |
| 사이드바 안 보인 메뉴 | 91 | **0** |

## 남은 SaaS 잔재 87화면 — 새 원인 (D30)

결제 링크는 0이 됐지만, 옛 잠금 86화면은 여전히 `SubscriptionGuard`의 두 번째 분기에 걸린다(본문 48~56자: "모듈 이용 권한이 없습니다." + "회사 관리자에게 구독 상태와 이용 권한을 확인해 주세요.").

- `src/contexts/auth/fromMeProfile.ts:36`이 `moduleAccess`를 `Object.keys(subscription?.modules ?? {})`(SaaS 구독)에서 만든다. 로컬은 구독이 없으니 마스터도 `[]`다.
- `src/components/SubscriptionGuard.tsx`: 모듈 플래그가 켜져 `subscribed=true`가 되지만, `moduleAccess`가 배열이고 옛 ID(finance·hr…)가 없으니 `assigned=false` → `notAssigned` 분기로 잠근다.
- 기준선 때는 플래그가 꺼져 W4 분기("모듈 보기")로 잠겼고, 지금은 같은 화면이 다른 분기로 잠긴다. 87번째는 `/settings/billing/history`(D27).
- 고칠 자리 후보: 로컬 모드에서 마스터(또는 좌석 배정자)의 `moduleAccess`를 켜진 모듈 기준으로 만들기(fromMeProfile) — 인증 문맥 파일이라 부모 판단 뒤 계약.

## 남은 결함 표

| 번호 | 결함 | 재크롤 상태 | 근거 |
|---|---|---|---|
| D16 | `GET /api/v2/r/branches` 404 RESOURCE_NOT_FOUND | **남음** (/dashboard · /settings/audit-logs, 토스트 1건의 원인) | full2 차단 응답 표 |
| D17 | 410 3건 | **남음** 3건 그대로: `/api/companies/branches`(/mobile/dashboard) · `/api/finance/cards/codef/connection`(/finance/cards) · `/api/v2/impersonation/sessions`(/settings/support-access) | 같음 |
| D19 | /board/notice React #418 | **남음** | full2 페이지 오류 |
| D20 | 늘 켜짐 화면이 옛 core 가드에 묶임 | **판정 보류** — /dashboard/security·/settings/compliance·worm 이 여전히 잠기지만 지금은 D30(모듈 권한 배열)에 먼저 걸린다. D30 뒤 다시 잰다 | full2 SaaS 잔재 표 |
| D30 (새) | 로컬 마스터 `moduleAccess=[]` → 가드 86화면 잠금 | 새로 드러남 | 위 절 |
| D31 (새) | `/api/v2/hr/me/leave-balance`·`/hr/me/attendance` 404 EMPLOYEE_NOT_FOUND (/hr/my-leave · /mobile/dashboard) — 로컬 마스터에 직원 행이 없다 | 새로 드러남(기준선은 403 에 가려 있었다) | full2 차단 응답 표 |
| D27 | /settings/billing/history 구독 문구 | 남음 | full2 SaaS 잔재 표 |

## 단언 모드 기준선

D30 이 고쳐지기 전 상태라 이 재크롤을 `CRAWL_ASSERT=1` 기준으로 잡지 않는다. D30 뒤 한 번 더 재크롤해 그 결과를 기준으로 삼는다.
