# 지점 격리 스위치 화면 — REVIEW

> C4 Level 3 (Component). 2026-10-08. 검수: 코덱스(gpt-5.6-sol, read-only, "승인 불가" 판정·12건) → 클로드가 코드 대조 후 채택 여부 결정. 근거 파일:줄은 클로드가 직접 열어 확인했다(main 09f24930, COBIL-admin db6eed9).

## 판정표
| # | 지적 | 판정 | 반영 |
|---|---|---|---|
| R1 | 관리자앱 회사 수정 API 가 점검표 없이 `branch_isolation` 을 켤 수 있다(`COBIL-admin/.../companies/[code]/route.ts:9,80-82`) | **채택** | 관리자앱은 `false` 만 허용(긴급 끄기), `true` 는 400 "대표가 코빌원 설정에서 켭니다". 계약 H1-ADM |
| R2 | 관리자앱 회사 이동이 `is_approved:true, branch_uid:null` 로 만들어 격리 회사의 전사 조회자가 된다(`users/[uid]/route.ts:138-151`) | **채택** | 대상 회사가 켜져 있으면 `is_approved:false`(승인 대기 → 화면 승인 때 지점 필수). 꺼진 회사는 그대로. H1-ADM |
| R3 | 지점 코드 가입이 삭제·불일치 지점이어도 지점 없이 가입된다(`resolveJoinBranch.ts:32-42` — 초대 이름 경로 :50 은 이미 막음) | **채택** | 켠 회사에서 코드 경로도 branch_uid 미해결이면 `BRANCH_CHANGED`. H1C |
| R4 | `readBranchSwitch` 가 읽기 실패를 false(꺼짐)로 처리 — 장애 순간 전사 데이터 반환(`serverScope.ts:8-15`) | **채택(변형)** | 문서 없음·필드 없음만 false, 읽기 예외는 **true**(켜진 것으로 간주 — 전사 사용자는 영향 없고 지점 직원만 좁아짐. throw 는 호출 28곳이 500 이 되고 기존 테스트 mock 이 깨져 배제). H1C |
| R5 | 일반 지점 변경이 `allowed_branch_uids`·`canViewAllBranches` 를 유지 | **기각** | 상위 설계 §3 의 의도된 분리: 추가 열람 지점·전 지점 권한은 대표가 권한 탭에서 명시적으로 준 것. 대신 점검표 R9 명단에 이 사람들이 보이게 해 켜기 전 대표가 확인 |
| R6 | 전근 승인 중 지점 조회 오류면 이름만 기록하고 성공(`transferHandlers.ts:106-142`) | **채택** | 켠 회사에서는 조회 오류·미해결이면 409 `BRANCH_CHANGED`, 이름만 기록 금지. 꺼진 회사는 그대로. H1C |
| R7 | 점검표가 `''`·삭제된 지점 uid·잘못된 타입을 정상으로 센다 | **부분 채택** | `''` 은 잔여로: `count(where('branch_uid','>',''))` 로 변경(문자열 외 타입은 범위 필터에서 자동 제외 = 잔여). 삭제된 지점 uid 는 기각 — 새는 방향이 아니라 지점 직원에게 안 보이는 방향(fail-closed) |
| R8 | 52회 집계와 켜기 update 사이 쓰기 경쟁 | **기각** | BR1-write 이후 모든 서버 쓰기 경로가 branch_uid 를 찍으므로 잔여는 늘지 않는다(상위 설계 §9 순서). POST 는 직전에 재계산한다. 남는 창은 클라이언트 직접 쓰기뿐인데 격리 컬렉션은 규칙상 클라이언트 생성 시 branch_uid 필수(E1) |
| R9 | 본사 명단이 실제 전사 조회자(admin·이사 이상·전 지점 권한)를 반영 안 함 | **채택** | `hqStaff` → `companyWideStaff`: `isCompanyWide` 가 참인 승인 직원 전원 + 사유(`HQ`·`ROLE`·`RANK`·`ALL_BRANCHES`) + 추가 열람 지점 보유자(R5). 버전 해시는 uid+사유 정렬 |
| R10 | 이미 켜진 회사에서 다른 사용자 로그인 시 이전 사용자 캐시 미정리 | **기각** | 켠 회사 지점 직원의 클라이언트 쿼리는 `branch_uid in` 필터가 붙어(subscribeScoped) 캐시도 필터에 맞는 문서만 돌려준다. 전환 정리는 다층 방어용. 공용 PC 로그아웃 캐시 정리는 격리와 무관한 기존 한계로 별도 |
| R11 | 회사 정보가 잠시 없으면 false 로 축약 → 재로드 반복 가능 | **채택** | 훅 입력을 `unknown|off|on` 3상태로(회사 문서 미수신 = unknown, prev 로 기록 안 함). `sessionStorage` 에 `{cc}:{uid}` 정리 완료 표시 후 reload — 같은 세션 2회 금지 |
| R12 | 꺼진 회사에서도 새 `approveBranchUid` 가 해석돼 동작이 바뀐다 | **채택** | 켠 회사에서만 해석, 꺼진 회사는 값이 와도 무시(응답·쓰기 기존과 동일 — 테스트로 단언) |

## 계약 분할
- **H1A** (MY-DB 서버): 스위치 API + 점검표(R7·R9) + `/api/hr/staff` 승인 지점 필수(R12). HI4B 합류 뒤.
- **H1B** (MY-DB 화면): 설정 섹션 + 승인 지점 모달 + 전환 훅(R11) + 4개 로케일. H1A 와 병렬 가능(API 형태는 SPEC 고정).
- **H1C** (MY-DB 서버 fail-closed): R3·R4·R6.
- **H1-ADM** (COBIL-admin): R1·R2.
