---
intent: 관리자 앱 FAQ 챗봇의 "답을 못 찾음" 안내에 남은 옛 공개 메일(eorldjq2000@gmail.com)을 정본 공개 메일 codingbuilder@cobil.kr 로 바꾸고, 공개 연락처 시험이 이 파일도 검사하게 한다(매일 점검 check-bizinfo 6/7 FAIL 해소)
risk: low
base: "6d193cde"
bundle: 진행 중인 다른 코빌원 계약은 하위세션 레인(PGR168·PGR169~179·PGR180+·PGR167-x)에서 각자 검수 중이라 그 owns 를 넓히면 그 세션 검수 범위가 바뀌고, 디스패치 전 대기 계약이 없다
owns:
  - apps/admin/src/components/FAQChatbot.tsx
  - src/lib/legal/businessInfo.contact.test.ts
  - REPORT_ONE-BIZMAIL1.md
owns_source: 클로드 확인(lane/bizmail1 6d193cde). 점검 A:/안티그래비티/_tools/ops/check-bizinfo.mjs:21 이 apps/admin/src/components/FAQChatbot.tsx 를 대상으로 두고 :24 RETIRED_CONTACTS 의 eorldjq2000@gmail.com 을 찾아 FAIL. 정본은 COBIL-Home-Page main:src/config/businessInfo.js 의 email 'codingbuilder@cobil.kr'. git grep 결과 이 파일의 옛 메일은 68행 한 곳. 공개 연락처를 원문 검사하는 시험은 src/lib/legal/businessInfo.contact.test.ts(FILES 목록, :31 에 고객 앱 src/components/FAQChatbot.tsx 만 있고 관리자 앱 파일은 없음). 관리자 앱에서 FAQChatbot 을 import 하는 시험은 없음(git grep FAQChatbot).
verify: npx vitest run src/lib/legal/businessInfo.contact.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# ONE-BIZMAIL1 — 관리자 FAQ 챗봇 옛 공개 메일 교체

## 원인 (클로드가 확정)
- 고객 앱 `src/components/FAQChatbot.tsx:70` 은 ONE-CONTACT1 때 이미 `codingbuilder@cobil.kr` 로 바뀌었지만, 관리자 앱 사본 `apps/admin/src/components/FAQChatbot.tsx:68` 은 빠졌다.
- 시험 `src/lib/legal/businessInfo.contact.test.ts` 의 `FILES` 목록(21~40행)에 관리자 앱 파일이 없어서 시험이 이를 못 잡았다.

## 할 일 (이 순서대로)
### §1 실패하는 시험 먼저
`src/lib/legal/businessInfo.contact.test.ts` 31행
```
  'src/components/FAQChatbot.tsx',
```
**바로 아래에** 다음 한 줄을 넣는다(들여쓰기 공백 2칸, 작은따옴표, 줄 끝 쉼표, 파일의 기존 CRLF 줄바꿈 유지, BOM 없음):
```
  'apps/admin/src/components/FAQChatbot.tsx',
```
이 파일의 다른 줄은 고치지 않는다. 이 상태에서 `npx vitest run src/lib/legal/businessInfo.contact.test.ts` 를 돌리면 새 항목 `apps/admin/src/components/FAQChatbot.tsx 에 전화번호·구 이메일이 없다` 1건이 `eorldjq2000@gmail.com` 때문에 실패해야 한다(실패를 확인한다).

### §2 메일 교체
`apps/admin/src/components/FAQChatbot.tsx` 68행의 문자열 안에서 `eorldjq2000@gmail.com` 한 군데만 `codingbuilder@cobil.kr` 로 바꾼다. 바꾼 뒤 68행은 다음과 같다(앞 공백 12칸, 줄 끝의 공백 한 칸도 원래대로 둔다, CRLF 유지, BOM 없음):
```
            text: "죄송합니다, 입력하신 내용에 대한 답변을 찾지 못했어요. 😢 더 자세한 문의는 고객센터 이메일(codingbuilder@cobil.kr)로 연락해 주시면 빠르게 도와드리겠습니다!" 
```
그 다음 verify 를 포그라운드로 돌려 exit 0 을 확인한다.

## 금지
- 관리자 앱의 다른 `eorldjq2000@gmail.com`(admin-logs·admin-team·users·Sidebar·useParcelProvider·useUsagePricing·adminLogsPg.test.tsx 등)은 공개 연락처가 아니라 마스터 계정 식별 조건이다 — 수정 금지.
- 고객 앱 `src/components/FAQChatbot.tsx`·`src/lib/legal/businessInfo.ts`·번역 파일 수정 금지.
- 시험 단언 삭제·완화, `it.skip`, 시험 제목 변경, `FILES` 의 기존 항목 삭제 금지.
- `scripts/harness/baseline.json` 수정 금지.

## 허용
- 위 두 파일의 지정한 줄만 고치고 보고서 파일을 만든다.
- 커밋: `git commit -m "fix(admin): ONE-BIZMAIL1 관리자 FAQ 챗봇 옛 공개 메일을 codingbuilder@cobil.kr 로, 공개 연락처 시험에 관리자 사본 추가"`

## 보고
`REPORT_ONE-BIZMAIL1.md`: §1 에서 실패한 시험 이름 1줄, verify 결과(통과 시험 수·line-guard exit).
