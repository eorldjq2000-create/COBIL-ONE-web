# npm audit 15건 정리 — 격리 브랜치(`chore/npm-audit-fix`) 작업 (v2, 2차 검토 반영)

**이 워크트리(`MY-DB-npm-audit-fix`)에서만 작업. 메인 저장소(`MY-DB`)는 절대 건드리지 말 것. 이 브랜치를 main에 병합하거나 origin에 push하지 말 것 — 검증 끝나면 사람이 직접 판단.**

**`npm audit fix --force` 절대 금지.** 특정 패키지만 지정해도 React/Next.js 같은 핵심 메이저 패키지까지 강제로 바뀔 수 있음.

## 사전 조사 결과 (Claude가 `npm audit --json`으로 직접 재확인함)

패키지별 정확한 심각도(1차 계획의 "next-pwa가 High"는 부정확했음 — 정정):

| 패키지 | 심각도 | 비고 |
|---|---|---|
| `xlsx` | **High** | fix 없음. 서버사이드(`finance/fallback/services/{vat,card,bank}Processor.ts`)에서도 실제 파싱됨 확인 |
| `serialize-javascript` | **High** | `@ducanh2912/next-pwa`(자체는 moderate) → `workbox-build` → `@rollup/plugin-terser` 체인의 최하단 |
| `@ducanh2912/next-pwa`, `workbox-build`, `workbox-webpack-plugin`, `@rollup/plugin-terser` | Moderate | 전부 next-pwa 체인 |
| `uuid`, `@opentelemetry/core`, `gaxios`, `teeny-request`, `retry-request`, `@google-cloud/storage`, `@google-cloud/pubsub` | Moderate | `firebase-admin`/`firebase-tools` 전이 의존성 |

`@ducanh2912/next-pwa`는 `next.config.ts`에 `withPWA` 연결이 전혀 없고 저장소 어디서도 import 안 됨 확인. `finance/fallback/route.ts`에 파일 크기 제한이 실제로 없음(로그만 `file.size` 남기고 검증 안 함) 확인.

## 작업 순서

### 1단계 — 안 쓰는 `@ducanh2912/next-pwa` 제거 + 실제 PWA 동작 회귀 확인

agy가 할 일:
```
npm uninstall @ducanh2912/next-pwa
npm ls @ducanh2912/next-pwa workbox-webpack-plugin workbox-build 2>&1  # 제거된 체인이 다시 안 딸려오는지 확인
```
- `next.config.ts`, `package.json` scripts, `.github/workflows/`(있다면)에서 `withPWA`/`next-pwa`/`workbox` 참조가 정말 0건인지 재확인
- `public/sw.js`, `public/firebase-messaging-sw.js`, `navigator.serviceWorker.register(...)` 호출부(클라이언트 코드)를 grep해서 이 패키지의 산출물 경로에 의존하는 게 없는지 확인
- `git status`로 두 정적 sw 파일이 변경 안 됐는지 확인

**Claude가 agy 완료 후 직접 할 일 (agy 범위 아님)**: `npm run build` 후 `npm run dev`(또는 build+start)로 로컬 서버 띄우고, Browser 프리뷰 도구로 실제 페이지 열어서 `navigator.serviceWorker`가 여전히 정상 등록되는지, FCM 관련 알림 권한 요청 UI가 그대로인지 눈으로 확인. (정적 파일 diff만으로는 "충분조건이 아니다"는 지적이 맞음 — 실제 등록 동작까지 봐야 함)

### 2단계 — Firebase 전이 의존성: `npm explain`으로 경로 확인 후 최소범위 조치

agy가 할 일, 순서대로:
1. `npm outdated firebase-admin firebase-tools` — current/wanted/latest 기록
2. `npm explain uuid`, `npm explain @opentelemetry/core` — 실제 부모 경로 기록(어느 패키지가 이걸 끌어들이는지)
3. `npm audit --json` 원본을 `audit-before.json`으로 저장해둘 것(작업 전 증거 보관, 나중에 diff 비교용)
4. 먼저 `npm update firebase-admin`(devDependency `firebase-tools`는 건드리지 말고 일단 보류)만 시도 — `package.json`의 semver 범위 안에서만 움직이므로 `--force`보다 안전. 실행 후 `npm ls firebase-admin uuid @opentelemetry/core`로 실제 어떤 버전으로 resolve됐는지, 해당 advisory가 사라졌는지 확인
5. 그래도 안 풀리는 게 있으면 그때만 `package.json`에 `overrides` 추가를 고려하되:
   - 전역 caret 버전(`"uuid": "^11.1.1"`) 금지. `npm audit`가 알려주는 정확한 patched 버전을 명시할 것
   - 가능하면 전역 override 대신 부모 패키지로 범위를 좁힌 nested override 형태를 우선 시도(예: `"overrides": { "firebase-admin": { "uuid": "..." } }` 형태 — npm 문서의 nested override 문법 확인 후 적용)
   - `overrides` 적용 후 `npm install` → `npm ls <패키지>`로 실제 resolve된 버전 확인
   - `overrides` 옆에 주석(또는 별도 `OVERRIDES_NOTES.md`)으로 "왜 넣었는지, 상위 패키지가 정식으로 이 버전을 지원하면 이 override는 지워도 됨"이라는 퇴출 조건을 남길 것
6. 런타임 검증: `node -e "require('firebase-admin')"` 같은 최소 로드 확인 + 기존 vitest의 firebase-admin mock 테스트들이 여전히 통과하는지
7. Firebase CLI 자체 버전 확인은 `npx firebase-tools@<현재 package.json에 명시된 정확한 버전>` 방식으로(버전 안 박고 `npx firebase-tools`만 쓰면 최신을 새로 받아버려서 실제 설치된 버전 검증이 안 됨 — 로컬 바이너리를 직접 확인하려면 `./node_modules/.bin/firebase.cmd --version` 사용)

**`firebase-tools` 제거는 이 브랜치에서 하지 말 것.** `.github/workflows/`, `package.json` scripts, `firebase.json`/`.firebaserc`, `scripts/` 디렉터리에서 `firebase`/`hosting`/`deploy`/`emulators` 호출을 전부 grep해서 실제 호출 경로가 0건임을 증명하는 **조사 보고서만** 작성. 실제 제거는 별도 PR/세션에서.

### 3단계 — `xlsx`: 교체는 보류, 서버 노출 경로 방어 상태만 표로 점검 (새 로직 추가는 여기서 하지 말 것)

`finance/fallback/services/{vatProcessor,cardProcessor,bankProcessor}.ts`(서버사이드 xlsx 파싱 경로) 각각에 대해 아래 방어층이 **이미 있는지 없는지**만 조사해서 표로 정리(있다/없다만 표시, 없는 걸 새로 구현하지 말 것 — 구현은 다음 단계 승인 후):

| 방어층 | 확인할 것 |
|---|---|
| 인증·권한 | `verifyUser` + 회사/지점 스코프 검증 있는지 |
| 파일 크기 제한 | Content-Length·실제 바이트 상한 있는지(현재 `finance/fallback/route.ts`는 없음을 이미 확인함 — 다른 두 곳도 같은지) |
| 파일 형식 검증 | 확장자/MIME만 보는지, magic bytes까지 보는지 |
| 구조 제한 | sheet/row/cell 수 상한 있는지 |
| 파싱 격리 | 타임아웃 있는지 |
| 데이터 매핑 | Zod `strict()`로 파싱 결과를 DTO 검증하는지, row를 그대로 spread하는지 |
| 감사·레이트리밋 | 업로드 rate limit·감사로그 있는지 |

대체 라이브러리 조사도 비교표만 추가로 남길 것(이번 라운드에서 실제 교체 코드 작성 금지):
`exceljs`(권장 후보) vs 현재 `xlsx` API(`XLSX.read`/`sheet_to_json`/`json_to_sheet`) 마이그레이션 규모, `.xls` 레거시 지원 여부, 클라이언트/서버 번들 분리 영향, 스트리밍 지원, 유지보수 상태를 표로.

**이번 라운드에서 새로 만들지 않을 것**: 배치 업로드 원자성/멱등성 강화, xlsx 방어 로직 실제 구현. 둘 다 발견되면 별도 항목으로 보고만 하고 사람 승인 후 별도 계획으로 진행.

## 검증 (모든 단계 공통, 순서대로)
1. `npm ci` (clean install, `node_modules` 지우고 lockfile만으로 재현되는지 — 반드시 `--legacy-peer-deps` 등 우회 없이)
2. `rm -rf .next tsconfig.tsbuildinfo` 후 `npx tsc --noEmit` — 에러 0건
3. `npm run lint` — 0 warnings
4. `npx vitest run` — 53개 테스트 통과 유지
5. `npm run build` — 정상 완료
6. `npm ls --all > deps-after.txt` — override/uninstall 후 peer dependency 경고나 중복이 새로 생기지 않았는지 이전 상태와 비교
7. `npm audit --json > audit-after.json` 저장, 시작 시 저장해둔 `audit-before.json`과 건수·심각도 diff
8. `npm audit --omit=dev`로 프로덕션 런타임만 따로 한 번 더 — devDependency(firebase-tools 등) 취약점과 실제 배포되는 코드의 취약점을 구분해서 기록
9. `public/sw.js`, `public/firebase-messaging-sw.js` — `git status`상 무변경 확인
10. `git diff --check` — 공백 오류 등 기본 점검
11. 커밋은 이 브랜치에만, **push/병합 금지**

## 최종 보고 형식
- `audit-before.json` vs `audit-after.json` 건수·심각도 비교표
- 제거/변경한 패키지와 정확한 근거(어떤 advisory가 해결됐는지)
- `overrides`를 넣었다면 정확한 버전과 퇴출조건
- `firebase-tools` 호출 경로 조사 결과(실제 제거는 안 했음을 명시)
- `xlsx` 서버 노출 3개 파일의 방어층 현황표 + 대체 라이브러리 비교표(교체는 안 했음을 명시)
- 위 검증 11개 항목 전부 통과 여부
