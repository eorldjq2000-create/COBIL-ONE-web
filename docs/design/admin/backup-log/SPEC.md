# F10 백업·복구 기록 — SPEC
## 1. 데이터
백업 결과: `firestore-backup` 크론이 F4 `withCronRun` 기록에 `{bytes, collections, bucket_path}` 를 processed 메타로 남김. 복구 연습: `RestoreDrills/{id}` `{quarter:'2026Q4', performed_at, performed_by, scope(복원 대상 컬렉션), target_project(시험 프로젝트), duration_min, result:'OK'|'PARTIAL'|'FAIL', notes, evidence_url?}` (append-only).
## 2. 체크리스트(문서 고정)
① 최신 백업 선택 ② 시험 프로젝트로 import ③ 샘플 회사 1곳 데이터 건수 대조 ④ 소요 시간 기록 ⑤ 시험 프로젝트 정리. 각 단계 체크 후 결과 저장.
## 3. 화면
`/backups`: 30일 달력(성공 초록/실패 빨강), 최근 연습·다음 예정(분기 말 30일 전부터 경고 배너), 연습 기록 폼.
## 4. 시험
분기 계산(KST), 기록 불변, 경고 조건.

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
