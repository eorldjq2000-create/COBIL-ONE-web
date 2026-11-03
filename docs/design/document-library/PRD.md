# PRD — 문서관리(사내 문서함)

> 작성 2026-11-03 (클로드, 설계 초안·구현 전) · 대상 MY-DB 고객 ERP · 짝 문서 SPEC·FLOW·WIREFRAME
> 계약: `docs/plans/MODULES/DOC-L-1~3.md` · 로드맵 순위 7(`docs/plans/ROADMAP100/BACKLOG.md`)

## 1. 한 줄 요약
회사 규정·양식·계약서·매뉴얼을 **폴더 + 버전 + 권한**으로 한곳에 모으는 사내 문서함. 결재 첨부·무역 서류처럼 흩어진 파일은 "연결"로 같은 목록에서 찾게 하고, 나중에 **AI 사내 문서 검색(RAG)** 이 이 문서함만 읽도록 바탕을 깐다.

## 2. 왜 하는가 (코드 근거)
| 지금 | 근거 |
|---|---|
| 파일 올리기 경로가 3갈래로 흩어짐: 공용 업로드(공개 URL), 무역 서류(비공개 presign), 백업 버킷(서명 URL) | `src/app/api/assets/upload-url/route.ts`(`publicUrl` 반환), `src/lib/trade/adapters/tradeObjectStore.ts`(presign 300초), `src/app/api/storage/offline-file/route.ts` |
| 결재 첨부는 결재 문서 안 `attached_file_url` 한 칸뿐 — 결재함 밖에서 못 찾음 | `src/app/api/approval/docs/route.ts` L29·L141, `src/components/approval/approval-form/GeneralFormSection.tsx`(R2Uploader) |
| "법인 자산 Portal" 화면은 계산기 카드 4개뿐, 문서 보관 기능 없음 | `src/app/[lang]/collaboration/assets/page.tsx` |
| AI 문서 검색이 읽을 원천이 없다(금고 검수 10-22 "RAG 없음") | `src/app/api/ai/*` 에 검색·임베딩 경로 없음 |

## 3. 사용자
| 사용자 | 하는 일 |
|---|---|
| 전 직원 | 권한 있는 폴더 열람·검색·내려받기 |
| 문서 관리자(master·admin 또는 폴더 관리자) | 폴더 만들기, 권한 지정, 올리기·새 버전·보관·삭제 |
| 결재 기안자 | 결재 첨부를 문서함에 "연결"(원본은 결재에 그대로) |

## 4. 범위
**포함(v1)**
- 폴더 트리(최대 3단), 폴더 권한(전체 / 관리자만 / 지정 부서·사람).
- 파일 올리기(PDF·이미지·Office·HWP·TXT, 50MB, 비공개 R2 + 5분 서명 URL), 새 버전 올리기, 이전 버전 내려받기.
- 이름·태그·설명 검색(접두 검색), 최근·즐겨찾기 없음(v2).
- 보관(archived)·삭제(소프트, 30일 뒤 정리 — 정리 작업은 v2), 법적 보존(legal hold) 표시 시 삭제 금지.
- 결재 첨부·무역 서류 **참조 연결**(복사 아님, 원본 권한 그대로 재확인).
- RAG 바탕 필드: `ai_indexable`, `text_status`(추출 상태) — **추출·임베딩 실행은 v1 제외**.

**제외(v1) — 이유**
- 본문 전문 검색·OCR·임베딩: 토큰 과금·벡터 저장소 결정 필요(open D-DOC-2).
- 온라인 편집·공동 편집: 범위 큼.
- 외부 공유 링크: 공개 URL 금지 원칙(보안) — 필요 시 별도 설계.

## 5. 기능 플래그
`SystemSettings/FeatureFlags.isDocLibraryReady` 또는 회사 `Companies/{cc}/Settings/FeatureFlags.docLibraryPilot` (무역 `isTradeOpen` 패턴, `src/lib/trade/tradeAccess.ts` L55). 꺼지면 메뉴는 보이고 화면은 "문서함은 준비 중입니다. 지금은 결재 첨부로 보관해 주세요." 안내.
R2 키(`R2_*` env)가 없으면 업로드 API 가 `STORAGE_NOT_CONFIGURED`(503) — 가짜 성공 금지(D1).

## 6. 성공 기준
1. 권한 없는 폴더의 문서는 목록·검색·다운로드 어디에도 안 나온다(시험으로 단언).
2. 다운로드 URL 은 5분 뒤 만료되고, 공개 도메인 URL 은 응답에 없다.
3. 같은 파일을 새 버전으로 올리면 버전 번호가 1 오르고 이전 버전도 받을 수 있다.
4. 연결한 결재 첨부는 결재 문서 읽기 권한이 없으면 열리지 않는다.
5. 플래그 off·R2 미설정에서 각 안내 문구가 뜬다. verify exit 0.

## 7. 사장님 결정 필요
| # | 질문 | 추천 |
|---|---|---|
| D-DOC-1 | 회사당 저장 용량 한도(요금제별) — `src/lib/planLimits.ts` 에 용량 항목 없음 | v1 회사당 5GB 고정, 초과 시 업로드 거부 |
| D-DOC-2 | AI 검색(RAG) 저장소·과금 | 후속 설계(`AI-RAG-D`) — v1 은 필드만 |
| D-DOC-3 | 기존 공용 업로드(공개 URL) 결재 첨부를 비공개로 옮길지 | 별도 보안 계약(본 모듈 범위 밖, 발견사항으로 보고) |
