# 지점 격리 스위치 화면 — FLOW

> C4 Level 3 (Component). 2026-10-08 클로드 작성.

## 1. 켜기
```mermaid
sequenceDiagram
  participant M as 대표 브라우저
  participant API as /api/companies/branch-isolation
  participant FS as Firestore
  participant S as 지점 직원 브라우저
  M->>API: GET
  API->>FS: 26종 count() ×2, Users(승인·회사), Settings/HR, Branches
  API-->>M: enabled=false, checklist(ready, companyWideStaff, hqListVersion)
  Note over M: 잔여 0·고아 0 이고 전사 조회자 명단 확인 체크해야 버튼 활성
  M->>API: POST {enabled:true, confirmHqListVersion}
  API->>FS: 점검표 재계산(화면 값 신뢰 안 함)
  alt 미통과 또는 버전 다름
    API-->>M: 409 + 최신 checklist
  else 통과
    API->>FS: Companies.update(branch_isolation:true)
    API->>FS: WORM 로그
    API-->>M: 200 changed:true
    FS-->>S: 회사 문서 구독으로 branch_isolation=true
    Note over S: false→true 이고 전사 아님 → 안내 → terminate → 캐시 삭제 시도 → 새로고침
  end
```

## 2. 끄기
대표 POST `{enabled:false}` → 점검 없이 update + WORM → 즉시 효과(규칙이 회사 문서를 읽음). 지점 직원 브라우저는 아무것도 안 함(더 많이 보이게 되는 방향이라 캐시 정리 불필요).

## 3. 켠 회사에서 직원 승인
```
직원 관리 > 승인 클릭
  ├ 스위치 off → 지금처럼 /api/hr/staff {is_approved:true}
  └ 스위치 on
      ├ 대상에 branch_uid 있음 → 바로 승인
      └ 없음 → 지점 선택 모달(본사 포함) → /api/hr/staff {is_approved:true, approveBranchUid}
                 서버: 없는 지점 400 / 값 없음 400 BRANCH_REQUIRED (화면 우회 방지)
```

## 4. 실패·경계
| 상황 | 결과 |
|---|---|
| 점검 중 다른 직원이 승인돼 전사 조회자 명단이 바뀜 | 버전 불일치 409 → 화면이 새 명단을 다시 보여 주고 체크 해제 |
| 켜기 직후 지점 직원이 다른 탭을 열어 둠 | 그 탭 캐시는 남을 수 있음(알려진 한계, 온라인이면 규칙이 막음) |
| 이미 켜진 회사 직원이 새로 로그인 | 첫 로드는 전환이 아님 → 새로고침 없음 |
| clearIndexedDbPersistence 실패(다른 탭 사용 중) | 무시하고 새로고침 |
| admin 계정이 API 호출 | 403 |
