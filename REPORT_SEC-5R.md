# REPORT_SEC-5R

## ① 수정 파일과 owns 대조
- `next.config.ts` (owns: `next.config.ts`)
- `scripts/sec5-server.mjs` (owns: `scripts/sec5-server.mjs`)
- `scripts/sec5-snapshot.mjs` (owns: `scripts/sec5-snapshot.mjs`)
- `src/app/[lang]/layout.tsx` (owns: `src/app/**/layout.tsx`)
- `src/app/[lang]/not-found.tsx` (owns: `src/app/**/not-found.tsx`)
- `src/app/driver/driverIsolation.test.ts` (owns: `src/app/driver/**`)
- `src/app/driver/driverNonce.e2e.mjs` (owns: `src/app/driver/**`)
- `src/app/driver/layout.tsx` (owns: `src/app/driver/**`)
- `src/app/driver/not-found.tsx` (owns: `src/app/driver/**`)
- `src/app/driver/page.tsx` (owns: `src/app/driver/**`)
- `src/app/global-not-found.tsx` (owns: `src/app/global-not-found.tsx`)
- `src/app/layout.tsx` (삭제, owns: `src/app/**/layout.tsx`)
- `src/components/layout/AppRootShell.tsx` (owns: `src/components/layout/AppRootShell.tsx`)
- `src/components/layout/rootFont.ts` (owns: `src/components/layout/rootFont.ts`)
- `src/lib/http/driverCsp.ts` (owns: `src/lib/http/driverCsp*`)
- `src/lib/http/driverCsp.test.ts` (owns: `src/lib/http/driverCsp*`)
- `src/lib/seo/rootMetadata.ts` (owns: `src/lib/seo/rootMetadata*`)
- `src/lib/seo/rootMetadata.test.ts` (owns: `src/lib/seo/rootMetadata*`)
- `src/proxy.ts` (owns: `src/proxy.ts`)
- `src/proxy.driver.test.ts` (owns: `src/proxy.driver.test.ts`)
- `src/lib/config/nextConfigRoot.test.ts` (owns: `src/lib/config/nextConfigRoot.test.ts`)
- `REPORT_SEC-5R.md` (owns: `REPORT_SEC-5R.md`)

## ② verify 실제 출력 및 exit code
- `npx vitest run src/lib/config/nextConfigRoot.test.ts src/app/driver/driverIsolation.test.ts src/lib/http/driverCsp.test.ts src/lib/seo/rootMetadata.test.ts src/proxy.driver.test.ts`: PASS (exit 0)
- `node scripts/harness/line-guard.mjs && node scripts/check_i18n.js`: PASS (exit 0)

## ③ 사장님 확인 절차 (운영 배포 전 필수)
1. `git push origin <브랜치>` 실행 후 생성된 Vercel **Preview** 배포 URL 접속
2. `GET /api/health` → `200 OK` 확인
3. `GET /ko/login` → `200 OK` 확인
4. `GET /driver` → 응답 헤더에 `Content-Security-Policy: ... 'nonce-...'` 포함 여부 확인
5. 위 3가지가 모두 확인된 뒤에만 `git push origin master:main` 반영

## ④ 못 한 것 / 범위 밖 발견 사항
- 못 한 것: 없음
- 범위 밖 발견 사항: 없음
