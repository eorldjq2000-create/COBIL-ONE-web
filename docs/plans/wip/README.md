# 진행 중 작업 백업 (세션이 끊겨도 잃지 않게)

> 코드 작업자의 결과가 컨테이너 안에만 있을 때 클로드가 떠 둔 패치. **작업자가 정상 완료해 브랜치에 병합되면 이 폴더의 해당 패치는 지운다.**

| 패치 | 작업 | 기준 커밋 | 적용 |
|---|---|---|---|
| `TI-3_wip.patch` | 팝빌 세금계산서 발행 흐름 연결(진행 중 스냅샷) | `2350b4a` | `git apply --3way docs/plans/wip/TI-3_wip.patch` 후 tsc·시험으로 남은 부분 확인 |
| `LINE-B5B6_wip.patch` | 시험 6개 분할 + 안 쓰는 패키지 정리(진행 중 스냅샷) | 브랜치와의 공통 조상 | 같음. package-lock 충돌 나면 `npm install` 로 재생성 |

미완성일 수 있다 — 적용 뒤 반드시 `docs/plans/MASTER_PLAN.md` §6-1 절차로 검증하고 이어서 완성한다.

## 적용 사전 점검 (2026-11-04, 브랜치 `a078e2a` 기준 `git apply --check`)
| 패치 | 결과 | 안티가 할 일 |
|---|---|---|
| `LINE-B5B6_wip.patch` | `scripts/harness/baseline.json` **만** 충돌, 나머지 깨끗 | `git apply --exclude='scripts/harness/baseline.json' …` 후 harness 실행 결과로 baseline 을 **낮추는 방향으로만** 다시 기록 |
| `TI-3_wip.patch` | `src/locales/{en,ja,zh,ko}.json` 충돌, 나머지 깨끗 | `git apply --exclude='src/locales/*.json' …` 후 새 키는 **ko.json 에만** 추가(D3 — en/ja/zh 는 I18N-FINAL 에서). 필요한 키는 패치 안 locales 블록에서 찾아 옮긴다 |
