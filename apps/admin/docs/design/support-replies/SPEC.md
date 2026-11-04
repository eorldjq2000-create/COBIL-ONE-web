# SPEC — 관리자 1:1 문의 답변

## 0. 현황 (2026-09-25 코드 조사, 읽기 전용)

| 항목 | 사실 | 근거 |
|---|---|---|
| 컬렉션 | `SupportTickets` (최상위) | `MY-DB/src/app/[lang]/support/components/SupportContent.tsx:28,63` |
| 고객이 쓰는 필드 | `uid, email, company_code(없으면 null), company_name(없으면 null), user_name, title, content, status:'open', reply:null, created_at(serverTimestamp)` | 같은 파일 `:63-74` |
| 고객 읽기 | `where('uid','==',본인)` 실시간 구독, 메모리 정렬 | 같은 파일 `:26-50` |
| 고객 답변 표시 조건 | `status === 'open'` → "대기중", 그 외 → "답변완료" 배지. 답변 본문은 **`status === 'closed' && reply`** 일 때만 표시 | `MY-DB/src/components/support/SupportTicketCard.tsx:43-51, 81` |
| 고객 삭제 | 본인 문의 삭제 가능 | `SupportContent.tsx:91`, 규칙 `firestore.rules:761` |
| 규칙 | 읽기: 관리자·본인 / 생성: `uid == 본인` 만 확인 / 수정: 관리자 / 삭제: 관리자·본인 | `firestore.rules:757-762` (두 앱 파일 동일, rules-parity 게이트) |
| 복합 인덱스 | `SupportTickets` 없음 | `firestore.indexes.json` grep 0건 |
| 관리자앱 `/support` | 고객 화면 복사본. 본인 uid 문의만 조회 + 문의 접수 폼 | `src/app/support/page.tsx:23-27, 58-74` (250줄) |
| 관리자앱 사이드바 | `/support` 링크 없음 | `src/components/Sidebar.tsx:115-149` |
| 고객 알림함 | `Users/{uid}/Notifications` — 모바일 알림 화면이 `created_at desc limit 20` 으로 읽고 **`title`, `body`, `is_read`** 를 표시 | `MY-DB/src/app/[lang]/mobile/notifications/components/MobileNotificationsContent.tsx:12-19, 36-40, 135-140` |
| 서버의 알림 쓰기 선례 | DLQ 가 admin SDK 로 같은 경로에 `type, title, message, status:'unread', created_at` 로 씀(`body`·`is_read` 없음 → 화면에 본문이 안 나옴) | `MY-DB/src/app/api/system/dlq/route.ts:71-80` |
| 데스크톱 알림 | 고객앱 데스크톱에는 `Users/{uid}/Notifications` 를 읽는 화면이 없다(모바일 화면·탭바만) | `grep "Notifications"` MY-DB src |
| 관리자 API 패턴 | `verifyAdmin(req)` → `checkRateLimit` → 검증 → `adminDb` 쓰기 → `logAuditEvent` | `src/app/api/admin/user-role/route.ts` |

## 1. 결정: 상태값은 `ANSWERED` 가 아니라 기존 `'closed'`

- 고객 화면은 `status === 'closed'` 일 때만 답변 본문을 보여준다. `ANSWERED` 를 쓰면 배지는 "답변완료"로 바뀌는데 **답변 본문이 안 보인다.**
- 그래서 `'open'`(대기중) / `'closed'`(답변완료) 두 값만 쓴다. 고객앱 코드·기존 데이터 모두 무변경.
- 관리자 화면 라벨: open = "대기중", closed = "답변완료".

## 2. 데이터 — `SupportTickets/{id}` 필드 추가 (admin SDK 만 씀)

| 필드 | 타입 | 뜻 |
|---|---|---|
| `reply` | string | 답변 본문(기존 필드, null → 문자열). trim 후 1~2000자 |
| `status` | `'closed'` | 답변 시 |
| `replied_at` | Timestamp | 마지막 답변(수정 포함) 시각, serverTimestamp |
| `replied_by` | string | 답변한 관리자 uid |
| `replied_by_email` | string | 답변한 관리자 이메일(관리자 화면 표시용) |
| `first_replied_at` | Timestamp | 첫 답변 시각(수정해도 불변) |

고객앱은 새 필드를 읽지 않으므로 영향 없음.

## 3. API

### 3-1. `GET /api/admin/support-tickets?status=open|closed|all&company=<검색어>`
- `verifyAdmin(req)` (`lib/auth/verifyAdmin.ts`). 2차인증 설계가 들어가면 자동으로 2차인증 강제 대상.
- `SupportTickets` 를 `orderBy('created_at','desc').limit(300)` 로 읽고 상태·회사 필터는 **메모리에서**. `// ponytail: 최근 300건 메모리 필터, 문의가 월 수백 건을 넘으면 status+created_at 복합 인덱스(두 앱 indexes 동시 추가)로 전환`.
- 회사 필터: `company_name` 부분일치(대소문자 무시) 또는 `company_code` 완전일치. `"__none__"` 이면 회사 없는(개인) 문의.
- 응답: `{ tickets: [{ id, uid, email, user_name, company_code, company_name, title, content, status, reply, created_at_ms, replied_at_ms, replied_by_email }], truncated: boolean }` — 시각은 ms 숫자로 내려 화면이 `formatKstDateTime` 으로 KST 표시.
- `status`·`company` 파라미터 검증: status 는 3값 외 400, company 는 50자 초과 400.

### 3-2. `POST /api/admin/support-tickets/[id]/reply` body `{ reply: string }`
- `verifyAdmin(req)` → `checkRateLimit('admin_support_reply_<uid>', 60, 3600)`.
- 검증: `reply` 문자열, trim 후 1~2000자. `id` 는 `/^[A-Za-z0-9_-]{1,64}$/`. 실패 400.
- **트랜잭션** 안에서:
  1. 티켓 읽기 — 없으면 404(고객이 삭제한 경우 포함).
  2. `isFirst = ticket.status !== 'closed'`.
  3. 티켓 update: `reply, status:'closed', replied_at, replied_by, replied_by_email` + `isFirst` 면 `first_replied_at`.
  4. `isFirst` 이고 `ticket.uid` 가 문자열이면 `Users/{ticket.uid}` 읽어 존재할 때만 알림 `Users/{uid}/Notifications/support_reply_{ticketId}` 를 **`set`** (문서 id 고정 → 재시도·연타에도 1건).
- 커밋 후 `logAuditEvent(isFirst ? 'SUPPORT_TICKET_REPLY' : 'SUPPORT_TICKET_REPLY_EDIT', session, { targetId: ticketId, customer_uid, company_code, reply, reply_length, notified })`.
- 응답: `{ success:true, first:isFirst, notified, audited }`. 감사 실패(`audited:false`)면 화면이 "답변은 저장됐으나 감사 기록에 실패했습니다" 경고(기존 `auditLogger.ts` 와 같은 문구).
- 에러 매핑은 기존 라우트와 같게 `AUTH_FORBIDDEN` 403 / `AUTH` 401 / 그 외 500.

## 4. 알림 문서 (고객앱 모바일 알림 화면이 읽는 모양)

```
Users/{uid}/Notifications/support_reply_{ticketId}
{
  type: 'support_reply',
  title: '1:1 문의 답변이 도착했습니다',
  body:  '"<문의 제목 앞 40자>" 문의에 운영자 답변이 등록되었습니다. 고객센터에서 확인하세요.',
  message: <body 와 같음>,      // DLQ 선례·규칙 스키마 호환
  is_read: false,              // 화면이 읽는 필드
  status: 'unread',
  payload_data: { ticketId },
  created_at: serverTimestamp()
}
```
- 답변 **수정** 때는 알림을 새로 만들지 않는다.
- 고객 `Users` 문서가 없으면(탈퇴 등) 알림 생략, 응답 `notified:false`.

## 5. 화면 — 관리자앱 `/support` 를 문의함으로 교체

- 상단: 제목 "고객 문의", 필터(상태 3버튼, 회사 검색 입력), [새로고침]. 실시간 구독 대신 API 조회(2차인증 강제 경로를 타게 하고, `onSnapshot` 정리 부담을 없앰).
- 목록 행: 상태 배지 · 제목 · 회사명(없으면 "개인") · 작성자 이름/이메일 · 접수 시각(KST). 클릭하면 펼침.
- 펼침: 문의 본문(`whitespace-pre-wrap`), 기존 답변(있으면 답변자·시각 KST), 답변 입력칸(textarea, 2000자 카운터) + [답변 등록]/[답변 수정]. 저장 중 버튼 비활성. 성공 시 목록 재조회 + 토스트.
- "문의 접수" 폼과 삭제 버튼은 **제거**(관리자가 자기에게 문의하는 기능은 쓸 데가 없고, 삭제는 기록 유실).
- 사이드바: "고객 문의" NavItem 1줄(`/support`, `HeadphonesIcon`), 시스템 공지 위.
- 날짜는 `formatKstDateTime`(`src/lib/kst.ts:113`). `toLocaleString` 직접 사용 금지(kst-guard).

## 6. 구현 배치 (1개, verify = `npm run harness`)

1. `src/lib/support/supportReply.ts` (신규, 순수: `validateReply`, `validateTicketId`, `parseListQuery`, `filterTickets`, `buildReplyNotification(ticketId, title)`)
2. `src/lib/support/supportReply.test.ts` (신규)
3. `src/app/api/admin/support-tickets/route.ts` (신규, GET)
4. `src/app/api/admin/support-tickets/[id]/reply/route.ts` (신규, POST)
5. `src/app/api/admin/support-tickets/support-tickets.test.ts` (신규)
6. `src/hooks/useSupportInbox.ts` (신규: 조회·답변 호출, 토큰 첨부)
7. `src/components/support/TicketReplyForm.tsx` (신규)
8. `src/app/support/page.tsx` (문의함으로 교체 — 200줄 이하로 줄여 line-guard 여유 확보)
9. `src/components/Sidebar.tsx` (NavItem 1줄)

- MY-DB·`firestore.rules`·`firestore.indexes.json`: **변경 없음.**
- `Sidebar.tsx` 는 2차인증 배치 2 와 겹친다 → **병렬 금지**, 먼저 끝난 쪽 위에 이어서.
- 완료 조건: harness exit 0 + 브라우저 주행 스크린샷 — (고객앱 로컬) 시드 고객으로 문의 작성 → (관리자앱 로컬) `/support` 에서 보임 → 답변 등록 → (고객앱) 같은 문의 "답변완료" + "운영자 답변" 표시 → (고객앱 모바일 폭) 알림함 1건.

## 7. 테스트 표

**`supportReply.test.ts`**
- `validateReply`: `''`·공백만 → 실패 / 2000자 → 통과 / 2001자 → 실패 / 숫자·null → 실패 / 앞뒤 공백 trim 된 값 반환.
- `validateTicketId`: 영숫자·`_-` 통과 / `../x`, `a/b`, 65자, 빈 값 실패.
- `parseListQuery`: status 누락 → `all` / `ANSWERED` → 실패 / company 51자 → 실패.
- `filterTickets`: open 만 / closed 만 / 회사명 부분일치(대소문자 무시) / 회사코드 완전일치(부분일치 아님) / `__none__` 은 company_code null 만.
- `buildReplyNotification`: 문서 id `support_reply_<id>`, `body`·`message` 같음, `is_read:false`, 제목 40자 초과 시 잘림.

**`support-tickets.test.ts`** (거부 케이스는 부수효과 0회 단언)
- 관리자 아님(verifyAdmin 이 `AUTH_FORBIDDEN` 던짐) → 403, 트랜잭션·알림·감사 호출 0회.
- `reply` 빈 값 → 400, 트랜잭션 0회.
- 티켓 없음 → 404, 알림 0회, 감사 0회.
- 첫 답변(status open) → 티켓 update 에 `status:'closed'`·`reply`·`replied_by`·`first_replied_at`, 알림 set 1회(id `support_reply_<id>`), 감사 `SUPPORT_TICKET_REPLY` 1회.
- 수정(status closed) → 알림 0회, `first_replied_at` 미포함, 감사 `SUPPORT_TICKET_REPLY_EDIT`.
- 고객 Users 문서 없음 → 티켓은 저장, 알림 0회, `notified:false`.
- 감사 실패(`logAuditEvent` false) → 200 + `audited:false`.
- GET: status=open 필터 결과에 closed 없음 / `status=ANSWERED` → 400 / 응답 시각이 ms 숫자.
