# FLOW — 법인카드 승인내역 자동 수집 (CODEF)

> C4 Level 3 (Component) — MY-DB 서버 안의 부품과 외부 CODEF 사이 흐름. 상세 규칙은 SPEC.md.

## 0. 부품 지도
```mermaid
flowchart LR
  P[CodefCardPanel<br/>브라우저] -->|TLS · ID/PW| C[/connection route/]
  P --> S[/sync route/]
  C & S --> CFG[codefConfig] --> GA[(global_apis · MasterAPIs kill switch)]
  C & S --> CL[codefClient<br/>토큰·RSA·오류표] -->|HTTPS| X[(CODEF)]
  C & S --> ST[ConnectionStore] --> SP[(server_private/codef_card)]
  S --> M[codefCardMapper] --> CT[(CardTransactions)]
  C & S --> AU[(WORM 감사)]
  ADM[COBIL-admin] --> GA
  CT -.onSnapshot.-> L[CardsContent 목록]
```
클라이언트가 직접 닿는 곳은 `CardTransactions` 읽기뿐. `server_private`·`global_apis`는 서버만.

## 1. 연결 (POST /connection)
```mermaid
sequenceDiagram
  autonumber
  participant U as 재무담당자
  participant API as connection route
  participant X as CODEF
  participant ST as ConnectionStore
  U->>API: organization, id, password (+기관별 칸)
  API->>API: 인증·회사코드·권한≥7 → kill switch → card_enabled(전역→회사) → 키 완비 → 시도한도 5회/시간
  Note over API: 하나라도 막히면 403/503, CODEF 호출 0회
  API->>API: 입력 검증 → rsaEncrypt(password) → 원문 폐기
  API->>X: (토큰 없음/만료 1h 전) oauth/token
  API->>ST: 기존 connectedId?
  API->>X: 없으면 /v1/account/create, 있으면 /v1/account/add (같은 기관은 delete 먼저)
  X-->>API: connectedId · successList · errorList
  alt errorList 비었음
    API->>ST: connected_id_enc · accounts · env 저장
    API-->>U: 200 + WORM 감사(CREATE, 비밀 없음)
  else 오류
    API-->>U: 400 CARD_LOGIN_FAILED 등 (고정 문구, 저장 0회)
  end
```

## 2. 동기화 (POST /sync)
```mermaid
sequenceDiagram
  autonumber
  participant U as 재무담당자
  participant API as sync route
  participant ST as ConnectionStore
  participant X as CODEF
  participant DB as CardTransactions
  U->>API: idempotencyKey
  API->>API: 인증·권한·kill switch·토글·env 일치
  API->>ST: 트랜잭션 — lock 중? 오늘(KST) 한도? → count+1, lock 6분
  Note over API: 막히면 409/429, CODEF 호출 0회
  API->>API: 기간 = last_success_end−3일 (최초 30일) ~ 오늘 KST
  loop 연결된 기관마다 (순차)
    API->>X: approval-list (inquiryType 1, memberStoreInfoType 3)
    X-->>API: 승인 행 | 오류코드
    API->>DB: 결정적 ID·legacy_hash getAll → 새것 create / 기존은 CODEF 필드만 update / 엑셀 중복 skip
  end
  API->>ST: last_sync · last_success_end(성공 기관 있을 때) · lock 해제
  API-->>U: OK|PARTIAL|ERROR + 건수 (WORM 감사 UPDATE)
  DB-->>U: onSnapshot으로 목록 자동 갱신
```

## 3. 해제 (DELETE /connection?organization=)
권한 확인 → CODEF `/v1/account/delete` → accounts에서 제거(마지막이면 문서 삭제) → 감사(DELETE).
CODEF 실패해도 우리 연결은 끊고 `codef_delete_pending` 표시. **수집된 거래는 남긴다.**

## 4. 폴백 동선 (변경 없음, 입구만 유지)
- 토글 off / kill switch / 미연결 / 동기화 실패 → 엑셀 업로드(`/api/finance/fallback`, MANUAL_CARD)와
  수동 1건 등록(`/api/finance/cards/manual`) 입구가 항상 보인다.
- 세금·재무 화면 "스크래핑" 버튼 실패 토스트 → "법인카드 수동 등록하기"(기존 동작 유지).

## 5. 환경 전환 (코드 수정 없음)
1. 관리자: `codef_env`=demo + 데모 키 한 쌍 + publicKey를 **함께** 저장.
2. MY-DB 설정 캐시 최대 5분 뒤 반영, 토큰 캐시는 env 변경 감지로 무효.
3. 샌드박스에서 만든 connectedId는 env 불일치 → 상태 API `needsReconnect: true` → 화면이 재연결 안내.
4. 데모 하루 100회 초과 시 CF-00012 → `CODEF_QUOTA`. 정식 전환도 같은 절차.
