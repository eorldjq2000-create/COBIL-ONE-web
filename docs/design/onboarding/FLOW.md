# FLOW — 첫 설정 마법사

> C4 Level 3 (Component) — 카드·API·데이터 흐름. 화면 이름은 WIREFRAME.md 번호(W1~W4), 서버 규격은 SPEC §3 과 맞춘다.
> 전사 조감도(C4 Level 2)에서 이 기능은 "고객 앱(MY-DB) → Firestore(`my-db-e82f3`)" 한 칸 안에서 끝난다. 관리자 앱(COBIL-admin)·외부 API 는 건드리지 않는다.

## 1. 사용자 경로

```
가입 (register-master: 회사 문서 + Users master 생성, 14일 체험 — activeModules 없음)
 └ 첫 로그인 → /dashboard (기본 탭 ai, hooks/useMydbDashboard.ts:20)
    └ DashboardContent.tsx:120 앞에 <OnboardingCard>  (role 이 master/admin 일 때만 마운트·호출)
       ├ GET /api/companies/onboarding
       │   ├ visible:false → 카드 렌더 안 함 (직원·개인용은 호출 자체를 안 함)
       │   └ visible:true  → W1 카드: "첫 설정 · 남은 단계 N" + 단계 목록
       ├ 단계 [열기] → 해당 화면으로 이동 (표의 href, 새 기능 없음)
       │     └ 일을 마치고 /dashboard 로 돌아오면 카드가 다시 GET → 감지로 자동 완료
       ├ 단계 [건너뛰기] → POST {SKIP, step} → 낙관적 갱신 → 실패 시 되돌리고 토스트
       ├ approval 단계 [완료 표시] → POST {DONE, step:'approval'}   (감지 불가 단계만)
       ├ [1분 투어] → useGuideTour().startTour(기존 4스텝)  (CustomDashboardTab.tsx:38-61 재사용, 신규 투어 없음)
       └ [닫기] → 확인 없이 POST {DISMISS} → 카드 사라짐
 └ 설정 > 워크스페이스 (WorkspaceTabContent) 하단 "첫 설정 다시 보기" → POST {REOPEN} → /dashboard
```

- 카드는 대시보드 **모든 탭 위**에 있다(탭 `DashboardContent.tsx:122` 위). 탭 전환으로 다시 호출하지 않는다 — 훅이 마운트 때 1회 + 창 포커스 복귀 때 1회만 GET(`staleTime` 60초).
- `FirstDataEmptyState`(창고 0개 안내)는 카드가 보이는 동안 중복이므로 `!onboarding.visible` 일 때만 렌더하도록 조건 1개 추가(같은 파일 `:120`).
- 첫 창고 단계는 직접 `addDoc`(`useWarehouseMutations.ts:23`) 이라 서버 이벤트가 없다. 그래서 완료를 **저장하지 않고 감지**한다 — 어느 경로로 만들어도 맞는다.

## 2. 서버 흐름

```
GET:  verifyUser → 회사 코드(토큰) → role master/admin 확인 → Companies/{cc} 1건 읽기
      ├ 문서 없음 404
      ├ onboarding.dismissed_at 있음 → {visible:false, reason:DISMISSED}   (여기서 끝, 읽기 1건)
      ├ 구독 비활성 / 60일 창 밖 → 해당 reason 으로 끝 (감지 쿼리 없음)
      └ moduleOn() 으로 보이는 단계 결정 → 그 단계의 감지 쿼리만 Promise.all (limit 1~2)
         → computeOnboarding(순수 함수) → {steps, remaining} 응답   ※ 쓰기 0회
POST: verifyUser → role 확인 → body 검증(action/step 화이트리스트, 400) → 회사 문서 읽기
      → (DONE: 감지 가능 단계면 400 / 숨겨진 단계면 409) → 점 경로 update 1회 → 200
```

## 3. 변형 입력별 동작 (SPEC §6 과 1:1)

| 상황 | 카드에 보이는 것 | 이유 |
|---|---|---|
| 모듈 1개만 구독(예: 인사) | 회사 문서 정보 + 직원 초대, "남은 단계 2" | 구독 기록 있는 모듈의 단계만. 창고·품목·거래처는 core 라 숨김 |
| 전 모듈 구독 | 7단계 전부 | 순서 고정, 품목은 창고 전이면 "먼저 창고" 안내 |
| 체험 중, 아직 결제 전 | 회사 문서 + 창고·품목·거래처 (남은 4) | 체험은 전 모듈 허용이지만 장벽을 낮추려 core 까지만. 나머지는 구독 후 등장 |
| 직원 계정으로 접속 | 카드 없음 | 클라이언트가 호출 안 함. 직접 호출해도 403, 쓰기 0 |
| 진행 중 core 해지 | 창고·품목·거래처 사라짐, 남은 수 감소 | 기록은 문서에 남아 재구독 시 복원 |
| 진행 중 hr 추가 구독 | "직원 초대" 단계가 목록 끝에 추가, 남은 수 +1 | 카드를 닫은 경우엔 안 뜸 → 설정에서 "다시 보기" |
| 이미 데이터가 있는 회사 | 있는 만큼 처음부터 `완료(자동)` | 감지가 진실. 생성 60일 지난 회사는 카드 자체가 안 뜸 |
| 구독 만료 | 카드 없음(`SUBSCRIPTION_INACTIVE`) | 만료 회사에 설정 독촉을 하지 않는다. 결제 안내는 기존 SubscriptionGuard 몫 |
| 영업·생산·QMS 만 구독 | 회사 문서 정보 1단계뿐 | 알려진 한계 — PRD §6 다음 확인 1, 사장님 결정 사항 |

## 4. 각 단계 → 기존 기능 연결 (재사용만)

| 단계 | 사용자가 하는 일 | 기존 기능 |
|---|---|---|
| 회사 문서 정보 | 사업자번호·대표자·주소·로고·직인 입력 | `CompanyProfileSection` → `PUT /api/companies/profile` |
| 창고 만들기 | 이름 입력 | 사이드바/창고 화면의 창고 추가(`useWarehouseMutations`) |
| 품목 엑셀 이관 | 창고 선택 → 엑셀 올리기 → 미리보기 → 반영 | `InventoryImportModal` → `/api/inventory/excel-import` (preview → commit) |
| 거래처 등록 | 단건 입력 | `ClientsContent` → `POST /api/scm/clients` (엑셀 일괄은 없음) |
| 직원 초대 | 엑셀 올려 초대 링크 발급 | `StaffInviteImportModal` → `/api/hr/staff-invites/import` |
| 기초잔액 | 계정별 금액 입력 | `OpeningBalanceModal` → `/api/finance/opening-balance` |
| 결재선 | 양식별 기본 결재선 수정 | `ApprovalFormEditLineModal` → `/api/approval/forms` |

## 5. 예외 상황 정리

- **감지는 되는데 사용자는 "아직"이라고 느낄 때**(예: 창고만 만들고 품목은 0): 단계는 정확히 `todo` 로 남는다. 반대로 직원이 테스트로 거래처 1건만 넣어도 `done` — "1건 이상"이 기준이며 품질 판정은 하지 않는다.
- **창고를 지웠는데 품목 단계는 done**: `Lists/{id}/Items` 는 삭제된 창고(`is_deleted`)에서 제외하므로 `items` 도 todo 로 돌아간다. 완료는 항상 현재 데이터 기준이다(되돌아갈 수 있다).
- **같은 관리자가 두 탭에서 조작**: 점 경로 update 라 마지막 값이 이기고 서로의 키는 안 지워진다.
- **카드 API 장애**: 카드만 숨기고 대시보드는 정상(오류 토스트 없음). 온보딩이 업무 화면을 막으면 안 된다.
- **로그아웃·MFA 재인증**: `verifyUser` 가 401/MFA 응답을 주면 카드를 조용히 숨긴다(재로그인 흐름은 기존 `AuthContext` 몫).
- **날짜 표기 없음**: 저장 시각은 ISO UTC. 화면에 날짜를 보이지 않으므로 KST 변환 대상이 없다.
- **WORM 감사 로그 미적용**: 업무 데이터·권한·금액이 아니라 UI 진행 표시다. `logWORMEvent` 는 자체 트랜잭션을 열어(`lib/audit/wormLogger.ts:52-60`) 단순 필드 갱신에 과하다.
