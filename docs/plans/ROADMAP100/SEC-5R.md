---
intent: SEC-5R — SEC-5(기사 화면 격리·요청별 CSP nonce) 재적용 — 운영 500 원인(turbopack.root) 제거
risk: high
owns:
  - "next.config.ts"
  - "scripts/sec5-server.mjs"
  - "scripts/sec5-snapshot.mjs"
  - "src/app/**/layout.tsx"
  - "src/app/**/not-found.tsx"
  - "src/app/global-not-found.tsx"
  - "src/app/driver/**"
  - "src/components/layout/AppRootShell.tsx"
  - "src/components/layout/rootFont.ts"
  - "src/lib/http/driverCsp*"
  - "src/lib/seo/rootMetadata*"
  - "src/proxy.ts"
  - "src/proxy.driver.test.ts"
  - "src/lib/config/nextConfigRoot.test.ts"
  - REPORT_SEC-5R.md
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

# SEC-5R — SEC-5(기사 화면 격리·요청별 CSP nonce) 재적용 — 운영 500 원인(turbopack.root) 제거

## 배경
878b1d8(SEC-5)을 운영에 올린 직후 **모든 화면과 `/api/health` 가 500** → c7604ba 로 되돌림.
클로드 조사(2026-11-03): 레이아웃을 타지 않는 `/api/health` 까지 죽었으므로 레이아웃 이동이 원인일 수 없다. 모든 요청에 영향을 주는 변경은 `src/proxy.ts`(nonce 분기 — `/driver` 외엔 통과) 와 **`next.config.ts` 의 `turbopack: { root: path.resolve('..') }`**.
사장님 PC 에선 `..` = `코빌원/` 이 실재하지만 Vercel 빌드 머신에선 저장소 **바깥**을 가리킨다 → 서버 함수의 파일 추적 기준이 어긋나 런타임에 모듈을 못 찾는다(전 함수 500 과 일치).

## 할 일
1. `git revert --no-edit c7604ba` (되돌림을 되돌려 SEC-5 를 다시 살린다). 충돌 나면 멈추고 REPORT.
2. `next.config.ts` 의 `turbopack.root` 를 **삭제**한다. (경고 "multiple lockfiles" 가 거슬려 넣은 것이라면 `path.resolve(__dirname)` 로 — 저장소 안을 가리키게.) `globalNotFound: true` 는 유지.
3. 재발 방지 시험 `src/lib/config/nextConfigRoot.test.ts`: next.config 를 import 해 `turbopack?.root` 가 없거나 `process.cwd()` 아래인지 단언.
4. verify(전체 하네스) exit 0.
5. **운영 배포 금지.** REPORT 에 사장님 확인 절차를 적는다:
   `git push origin <브랜치>` → Vercel **Preview** 배포 URL 에서 `GET /api/health` 200, `/ko/login` 200, `/driver` 응답 헤더에 `Content-Security-Policy: …nonce-…` 확인 → 그 뒤에만 `git push origin master:main`.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix(security): SEC-5R SEC-5 재적용 + Vercel 에서 저장소 바깥을 가리키던 turbopack.root 제거(운영 전 화면 500 원인) + 재발 방지 시험`
