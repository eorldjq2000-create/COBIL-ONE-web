# 지점 격리 설계 (BR0) — 2026-09-29

> 상태: 설계 확정안(적대 검수 3라운드 반영). 실행 시점은 FINAL_PLAN §0 D1 의 사장님 결정.
> 쓰이는 곳: MY-DB·COBIL-admin 지점 격리 구현 계약(BR-SEC, BR1-core/master/write/rules/read, BR2, BR3)의 단일 기준. 실행 전 `MY-DB/docs/design/branch-isolation/` 로 복사·커밋(미추적 문서는 워크트리에 안 보임).
> C4 Level 3 (Component) — 규칙·판정 코어·쓰기 경로 단위.

## 1. 목표와 비목표
- 목표: "다지점 회사"에서 지점 직원은 자기 지점(+허용 지점, +공통) 거래 문서만 본다. 본사·임원·대표는 전부 본다(core.md §4). **지점이 없는 회사와 스위치를 끈 회사는 동작 변화 0.**
- 비목표(이번 설계 밖): 근태·급여·휴가의 지점장 범위(BR4), 3계층 허브(HUB) 관할 모델, 지점 간 재고 이동 결재.

## 2. 식별자 (가장 중요한 결정)
| 개념 | 값 | 저장 위치 | 쓰는 주체 |
|---|---|---|---|
| 지점 불변 ID `branch_uid` | `Companies/{cc}/Branches/{branchUid}` 문서 ID(자동 생성). **본사는 예약 ID `HQ`**(회사마다 lazily 생성) | 지점 마스터 | 서버만 |
| 공통 | 예약 값 `'공통'`(지점 문서 아님). 입력 변형 'common'·'공용' 은 저장 시 '공통' 으로 | 문서 필드 값 | 서버만 |
| 표시 이름 | `Branches/{uid}.name` | 지점 마스터 | 서버만 |
| 가입 초대 코드 `BR-xxxxxx` | **식별자 아님. 교체 가능.** 최상위 `BranchCodes/{code}` = `{company_code, branch_uid, branch_name}` | 서버 전용(규칙 read false 로 변경) | 서버만. 대표는 API 로 조회·재발급 |
- 기존 `Settings/HR.branches[]`(이름 배열)은 **호환용 사본**: 지점 마스터를 바꾸는 트랜잭션 안에서 함께 갱신(화면 10곳이 이걸 읽음). `Settings/HR.branch_codes` 는 제거(전 직원이 읽는 문서라 초대 코드 노출).
- 기존 `Branches` 컬렉션 3계층 필드(`tier`·`parent_hub_id`·`managed_branch_ids`)는 읽기만 호환, 쓰기 중단. `branches-collection/route.ts` POST 는 지점 마스터 생성 API 로 위임(단독 쓰기 경로 폐지), GET 은 새 스키마로. `AiSearchTab.tsx:46` 의 `branch_name` 필드 읽기 → `name`.

## 3. 사용자 필드 (Users/{uid} 최상위 — 클라이언트 쓰기 불가 규칙 유지)
- `branch_uid`: 소속 지점 ID. **없거나 null = 본사(HQ)**(D2). 지점 직원만 값이 있다 → 규칙 비용이 지점 직원에게만 생긴다(§5).
- `allowed_branch_uids`: 추가 열람 지점 ID 배열(서버만 씀). 기존 `custom_permissions.allowedBranches`(이름)는 읽기 호환만, 인사이동의 `custom_permissions:{}` 초기화와 분리.
- `branch`(이름)는 표시용 사본으로 계속 서버가 갱신.
- 쓰는 경로(전부 서버): 지점 코드 가입 `register-staff`(BranchCodes 에서 `branch_uid`), 회사 코드 가입 `companies/join`(null=본사), 승인 `approve-staff`(스위치 켠 회사는 지점 필수), 지점 변경 `staff-update changeBranch`, 즉시 인사이동 `immediateTransfer`, 인사이동 승인 `acceptTransfer`, 탈퇴 `leave-company`(null), 허용 지점 편집(`BranchesPermTab` → 서버 API 가 ID 로 저장).

## 4. 문서 필드
- 격리 컬렉션(규칙 `hasBranchAccess` 사용처 32곳 — 목록은 계약 때 규칙 파일에서 기계 추출)의 새 문서는 **서버가 `branch_uid` 를 찍는다** = 작성자 `branch_uid ?? 'HQ'`. 전사 사용자가 다른 지점을 지정하면 회사 지점 목록에 있을 때만.
- **update 시 `branch_uid` 불변**(서버 코드 + 규칙 `request.resource.data.branch_uid == resource.data.branch_uid`). 범용 동기화 `sync/universal/syncExecutor.ts:71-72,93-94` 는 클라이언트 `data` 에서 `branch_uid`·`branch_id`·`branchCode` 를 제거한 뒤 저장.
- 기존 `branch_id`(이름 혼재)는 그대로 두고 표시·호환용. 새 판정은 `branch_uid` 만 본다(옛 규칙이 새 값에 반응하지 않게 필드 분리).
- 결재 문서: 평탄 배열 `participant_uids`(기안자 + 결재선 모든 결재자 uid) 를 생성·결재선 변경 경로가 서버에서 씀 → 규칙에서 `request.auth.uid in resource.data.get('participant_uids', [])` 로 지점과 무관하게 허용(서버 `approvalDocVisibility` 와 동일 예외).
- 창고 품목 재고(`Inventory_Lists/{id}/Items`, collectionGroup Items)는 **회사 공통**(D1). 창고 목록 자체는 `branch_uid`(창고 소속) — 자기 지점 + '공통'.

## 5. 판정 (TS 코어와 규칙이 같은 순서)
```
companyWide(user) = role=='master' || role=='admin'(기존 isCompanyWideScope 와 동일) || rank 가 이사 이상(isRankAtLeast, @/constants/rankWeight 기준) || custom_permissions.canViewAllBranches==true
                    || user.branch_uid 가 없음/null/'HQ'          ← 본사 소속 = 전사 (core.md §4)
canSee(user, doc):
  1. companyWide(user)                         → 허용   (Users 문서만 읽음, 회사 문서 get 없음)
  2. company.branch_isolation != true          → 허용   (여기서만 Companies get 1회 — 지점 직원만 도달)
  3. doc.branch_uid in [user.branch_uid, '공통'] + user.allowed_branch_uids → 허용
  4. 결재: request.auth.uid in doc.participant_uids → 허용
  5. 그 외 거부 (branch_uid 없는 문서도 거부 = fail-closed. 그래서 스위치 켜기 전 BR2 백필 잔여 0 이 필수)
```
- 규칙 작성 규칙: get 은 `||` 오른쪽의 별도 함수 안에서만(단락 평가로 전사 사용자는 미평가), `let x = get(...)` 을 함수 첫머리에 두지 않는다. 에뮬레이터 ruleCoverage 로 전사 요청에서 get 미평가 확인. `allowed_branch_uids` 는 `is list` 확인 후 사용. **목록에 null 을 넣지 않는다.**
- 직급: 값을 통일하지 않는다. `isRankAtLeast(rank, min)` 한 함수(클라이언트·서버) + 규칙은 기존 `rankWeightOf`(10~100) 로 `>= 90`. 기존 `getPermissionLevel() >= 6/7` 임계는 건드리지 않는다.
- 현재 규칙과의 차이(정책 변경으로 명시): 지금 규칙은 `branch_id != 'HQ'` 인 사용자를 제한하지만 운영에 해당자 0명(Users.branch_id 는 없음 또는 'HQ' — 09-28 집계). 새 규칙에서 스위치 off 는 전원 허용.

## 6. 읽기 (클라이언트)
- 격리 컬렉션을 조회하는 약 30파일(목록은 계약 때 `git grep` 으로 열거, 1순위 알림센터 `useAlarmCenter.ts:20-26`)은 헬퍼 사용:
  - `scopedQueries(ref, constraints, scope)` → 전사·스위치 off 면 쿼리 1개 그대로, 아니면 `where('branch_uid','in', 허용목록)` 을 붙인 쿼리들(DNF: 기존 `in` 값 수 × 허용 수 ≤ 30 이 되게 분할).
  - `getScopedDocs(queries)`(병합·중복 제거·정렬), `subscribeScoped(queries, cb)`(각 쿼리 onSnapshot 병합, 해제 함수 1개 반환 — 실시간 화면 유지).
- 이름 기반 기존 필터(`useSalesDashboardData.ts:54,78,99`, `useWarehouseTransactions.ts:84`, `useSidebarWarehouse.ts:52-60`, 창고 `list_name` 접두어 `useClientsData.ts:55`)는 ID·이름 겸용 비교로 먼저 바꾼다(BR2 이관 순간 깨지지 않게).
- 스위치 값은 기존 회사 문서 구독(`useUserDocSubscription.ts:139-151`)을 재사용(새 리스너 금지). off→on 전환 시 비전사 사용자는 안내 후 `terminate()` → `clearIndexedDbPersistence()` 시도 → 실패해도 새로고침(다른 탭 열림 시 캐시 잔존은 알려진 한계로 문서화).

## 7. 서버 API (admin SDK — 규칙 우회)
- 조회형 집계 API(대시보드 통계·BI·재무 조회 등)는 `branchScope(user, switchOn)` 로 필터. 계산형(MRP·재고 계산·원가)은 필터 금지(본사 데이터 필요). 26개 분류표는 BR0 커밋 때 클로드가 작성해 이 문서 부록에 붙인다.
- `switchOn` 은 요청당 1회 읽어 코어에 인자로(각 API 가 Companies 를 따로 읽는 중복 구현 금지).

## 8. 스위치
- `Companies/{cc}.branch_isolation: boolean`. 쓰기: MY-DB 대표 전용 API(zod boolean, WORM 감사로그), COBIL-admin 회사 수정 API 에 필드 추가 + **boolean 타입 검사**(문자열 "true" 거부). 끄기는 즉시 효과(규칙이 회사 문서를 읽음).
- 켜기 전 체크리스트(서버가 계산해 화면에): 백필 잔여 0, 본사 소속(= branch_uid 없음) 직원 명단 확인 체크, 고아 지점 이름 0.

## 9. 데이터 이관 BR2 (클로드 실행, dry-run 기본)
- 지점마다 `Branches/{uid}` 생성(없으면), 본사 `HQ` 생성, 초대 코드를 `BranchCodes` 에 `branch_uid` 와 연결(코드 없는 옛 지점은 발급).
- Users: `branch`(이름) → `branch_uid`(이름 매칭). **`branch_id`('HQ' 오염값)는 보지 않는다.** 매칭 실패는 보고 목록.
- 문서: `branch_uid` = 작성자(created_by/uid/requester_uid 등 컬렉션별 필드 — 계약 때 표로)의 **작성 시점 지점**(BranchTransfers 승인 이력으로 날짜 판정, 이력 없으면 현재 지점). 작성자 불명 → 기존 `branch_id` 이름 매칭 → 그래도 없으면 보고 목록(추측 금지). `'공통'`·'common'·'공용' → '공통'.
- 결재 `participant_uids` 백필, `allowed_branch_uids` 채움. 재조회 잔여 0.

## 10. 실행 순서 (각 단계 끝에 크롤 수치 변화 0 확인)
1. **BR-SEC (지금 해도 되는 보안분 — 격리와 무관하게 이득)**: 범용 동기화의 클라이언트 지점 필드 제거·update 불변, 초대 코드 비공개(규칙 BranchCodes read false, `Settings/HR.branch_codes` 제거 → 대표 API), 인사이동 서버화(from=대상 직원, to 실존, 규칙 create false), 특수이름·중복·삭제 409, `error-logs` API 의 company_code·user_id 는 토큰에서.
2. BR1-core: `branchScope`·`isRankAtLeast`·판정표 테스트(배선 없음).
3. BR1-master: 지점 마스터 스키마·가입/승인/지점변경/인사이동의 `branch_uid` 쓰기·branches-collection 정리. COBIL-admin 은 별도 계약(사용자 상세 읽기 전용 표시·스위치 필드·prev_role).
4. BR1-write: 격리 컬렉션 쓰기 경로 전부 `branch_uid` 찍기 + `participant_uids`.
5. BR1-rules: 32 호출부 인자를 `branch_uid` 로, §5 순서, list 경로 에뮬레이터 테스트. **규칙 → 코드 순 배포 불필요**(새 필드라 옛 규칙이 반응 안 함) — 단 이 단계 배포 뒤에야 스위치를 켤 수 있다.
6. BR1-read: 헬퍼 + 30파일 + 이름 겸용 필터.
7. BR2 데이터 → BR3 스위치 화면 → 테스트 회사에서 켜고 코랩 지점·대표 계정 크롤.

## 11. 알려진 한계
- 스위치 켠 직후 다른 탭의 IndexedDB 캐시에 남은 타 지점 문서는 오프라인 상태에서 보일 수 있다.
- 3계층 허브 관할(managed_branch_ids)은 지원하지 않는다(필요 시 `allowed_branch_uids` 로 대체).
- 인사이동 이력이 없던 기간의 문서는 현재 지점으로 귀속된다.
