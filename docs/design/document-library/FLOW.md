# FLOW — 문서관리(사내 문서함)

## 0. 부품 지도
```mermaid
flowchart LR
  UI[DocLibraryContent<br/>/collaboration/documents] -->|GET| L[/api/docs*/]
  L --> ACC[docAccess 순수함수] 
  L --> FS[(DocFolders · Documents · Versions)]
  L -->|presign PUT/GET 300s| R2[(R2 비공개 docs/cc/…)]
  L --> AU[(감사로그)]
  L -.LINK 권한 재확인.-> AP[(결재 문서)] & TR[(TradeDocuments)]
```

## 1. 핵심 경로(브라우저 주행 대상) — 폴더 만들기 → 올리기 → 새 버전 → 내려받기
| 단계 | 사용자 | 시스템 |
|---|---|---|
| 1 | 관리자 로그인 → 메뉴 협업 › 사내 문서함 | 플래그 확인 → 폴더 트리 GET |
| 2 | [새 폴더] "규정" · 권한 "전체" | POST folders → 트리 갱신 |
| 3 | "규정" 선택 → [올리기] → 파일 선택·제목 | upload-intent → R2 PUT(브라우저 직접) → commit(머리 검사) → 목록에 v1 |
| 4 | 같은 문서 [새 버전] | upload-intent(doc_id) → PUT → commit → v2, 버전 목록 2줄 |
| 5 | v1 [내려받기] | download?v=1 → 5분 URL → 새 탭 |
| 6 | 일반 직원으로 로그인 | "규정" 보임(ALL). 권한 LIST 폴더는 안 보임 |

## 2. 올리기 순서
```mermaid
sequenceDiagram
  autonumber
  participant B as 브라우저
  participant A as /api/docs
  participant R as R2
  B->>A: upload-intent(folder,title,mime,size,idem)
  A->>A: 인증·플래그·폴더쓰기권한·MIME·50MB·용량·R2 env
  A->>A: tx: Documents(신규) + Versions/n(PENDING) + 멱등 기록
  A-->>B: upload_url(300s)
  B->>R: PUT 파일
  B->>A: commit(sha256)
  A->>R: HEAD(크기) + GET Range 0-8191(머리 검사)
  alt 정상
    A->>A: tx: Versions/n READY, current_version=n, DocUsage += size, 감사
    A-->>B: ok
  else 불일치
    A->>R: DELETE 객체
    A-->>B: 400 TYPE_MISMATCH / 409 UPLOAD_MISSING
  end
```
- PENDING 버전이 24시간 넘게 남으면 v2 정리 작업 대상(v1 은 목록에서 숨김만).

## 3. 결재 첨부 연결
1. 결재 상세(기존 `ApprovalDetailModal`)는 v1 에서 손대지 않는다 → 문서함 화면의 [연결] 에서 결재 문서 번호로 고른다.
2. 서버가 결재 문서를 읽어 `attached_file_url` 존재·읽기 권한 확인 → `Documents(kind=LINK_APPROVAL, source_ref)` 생성.
3. 열 때마다 원본 권한 재확인 → 원본 URL 로 이동(원본이 공개 URL 이면 그대로 — D-DOC-3).

## 4. 오류 경로
| 상황 | 결과 |
|---|---|
| 권한 없는 폴더에 올리기 | 403 FORBIDDEN, R2 호출 0 |
| 용량 초과 | 507 QUOTA_EXCEEDED, 문서 미생성 |
| R2 미설정 | 503 STORAGE_NOT_CONFIGURED |
| legal_hold 삭제 | 409 LEGAL_HOLD |
| 플래그 off | 403 FEATURE_OFF (화면은 준비 중 안내) |
