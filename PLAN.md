# 결재 시스템 긴급수정 3건 (반복폴링 / 결재자경로버그 / 대표단독결재)

## Context
사장님이 실사용 중 발견한 3가지 문제:
1. Vercel 로그에 가만히 켜두기만 해도 `HEAD /`, `HEAD /ko`가 3초마다 무한 반복 — 원인 조사 완료.
2. `approval.service.ts`의 결재자 이름/직급 조회가 존재하지 않는 Firestore 경로를 봐서 항상 실패.
3. "결재자를 아무도 지정 안 하고 올린" 문서가 영원히 대기 상태로 남음(그 특정 문서는 예전 검증로직 이전에 만들어진 거라 지금은 재발 안 함) — 하지만 그 과정에서 **1인 회사(결재자로 지정할 동료가 아예 없는 경우)는 지금도 결재 문서를 아예 못 올린다**는 진짜 기능 공백이 확인됨. 대표 혼자 결재받는 방식으로 해결하기로 함.

## 목표

### 1. 무한 폴링 수정 — `src/hooks/useOfflineSyncQueue.ts`
**원인**: `MainLayout.tsx`가 이 훅을 두 곳(사이드바 관련 훅 경유, `SyncCenterBanner`)에서 각각 독립적으로 마운트합니다. 각 인스턴스가 자기만의 `BroadcastChannel('offline_sync_channel')`을 열고 리더 선출을 하는데, `BroadcastChannel`은 같은 탭 안의 "다른 인스턴스"에게도 메시지를 전달합니다. 그래서 인스턴스 A가 리더가 되며 보낸 HEARTBEAT를 인스턴스 B가 받아 `setIsLeader(false)`하고 3초 뒤 재선출을 예약하는데, 이 재선출도 다시 HEARTBEAT를 쏘고 서로한테 반사되는 핑퐁이 무한 반복됩니다. 이 훅의 메인 `useEffect`(18-117번 줄)가 `[isLeader]`를 의존성으로 갖고 있어서, `isLeader`가 바뀔 때마다 effect 전체가 재실행되고 그 안의 `syncServerTime()`(46-61번 줄, `fetch(window.location.origin, {method:"HEAD"})`)도 매번 다시 호출됩니다. 이게 로그에서 본 3초마다의 `HEAD /` 요청의 정체입니다.

**수정**:
- 메인 `useEffect`의 의존성 배열에서 `isLeader`를 제거하고(`[]`로), effect 내부에서 `isLeader`의 최신값이 필요한 곳(`handleOnline`, `handleVisibilityChange`의 `if (isLeader) flushQueue()` 부분)은 `useRef`로 최신값을 추적해서 읽으세요(예: `const isLeaderRef = useRef(false); ... setIsLeader(v) 대신 isLeaderRef.current = v; setIsLeader(v);` 처럼 ref와 state를 같이 갱신하고, 콜백 안에서는 `isLeaderRef.current`를 읽게 하세요). 이렇게 하면 리더 선출 로직 자체(BroadcastChannel, HEARTBEAT, syncServerTime)는 마운트 시 한 번만 실행되고, `isLeader` state가 바뀌어도 effect가 재실행되지 않습니다.
- **추가로**, 이 훅이 페이지당 2번 이상 중복 마운트되는 구조 자체도 정리하세요: `MainLayout.tsx`가 `useOfflineSyncQueue()`를 한 번만 호출하고 그 결과를 React Context로 감싸서, `useSidebarWarehouse`/`SyncCenterBanner` 등 필요한 곳은 이 Context를 구독하도록 바꾸세요(새 Context 파일을 만들거나 기존 적절한 Context에 합류시키세요 — 코드베이스 구조 보고 판단). 이렇게 하면 `BroadcastChannel`/리더선출/오프라인큐가 앱 전체에서 정확히 1개만 존재하게 됩니다.

### 2. 결재자 정보 조회 경로 수정 — `src/services/approval.service.ts`
`resolveApproverAuth` 함수(55-87번 줄) 안의 `db.collection('Companies').doc(companyCode).collection('Users').doc(approverUid)`는 존재하지 않는 경로입니다(실제 스키마는 `Users`가 최상위 컬렉션). `db.collection('Users').doc(approverUid)`로 고치고, 조회한 문서의 `company_code`가 인자로 받은 `companyCode`와 일치하는지 확인하는 방어 코드를 추가하세요(테넌트 격리 — 다른 회사 유저 문서를 잘못 읽지 않도록).

### 3. 대표 단독결재 — 결재자 없는 1인 회사도 결재 가능하게
**서버**: `src/services/approval.service.ts`의 `createRequest` 함수(10-44번 줄)에서, `payload.approval_line`이 비어있거나(`undefined` 또는 `length===0`) `is_enterprise_auto`가 아닌 일반 결재 문서인 경우, 저장 직전에 해당 회사의 대표를 조회해서 자동으로 결재선에 1명짜리로 채워 넣으세요:
```typescript
if ((!payload.approval_line || payload.approval_line.length === 0) && !payload.is_enterprise_auto && payload.doc_type !== '휴가신청서') {
  const ceoSnap = await db.collection('Users')
    .where('company_code', '==', companyCode)
    .where('rank', '==', '대표')
    .limit(1).get();
  let ceo = ceoSnap.docs[0];
  if (!ceo) {
    const masterSnap = await db.collection('Users')
      .where('company_code', '==', companyCode)
      .where('role', '==', 'master')
      .limit(1).get();
    ceo = masterSnap.docs[0];
  }
  if (ceo) {
    payload.approval_line = [{
      uid: ceo.id,
      name: ceo.data().user_name || '대표',
      rank: ceo.data().rank || '대표',
      status: 'PENDING'
    }];
  }
}
```
(정확한 필드명/조건은 기존 코드 컨벤션에 맞춰 다듬으세요 — 위는 의도 설명용 예시입니다.) 회사에 대표/master가 아예 없는 극단적인 경우엔 기존처럼 빈 결재선으로 두거나(그러면 클라이언트가 에러를 보여줌) 에러를 리턴해도 됩니다.

**클라이언트**: `src/components/approval/ApprovalFormModal.tsx`의 `handleSubmit`(121번 줄 부근) 안 "최소 1명 이상의 결재권자를 지정해주세요" 하드블록(135-139번 줄)을 완화하세요 — `availableStaff`가 비어있는 경우(선택할 동료가 아예 없는 1인 회사 상황)에는 에러 대신 그대로 제출을 진행시키고, 제출 전 안내 문구("결재자를 지정하지 않으면 대표님 단독 승인으로 처리됩니다" 등)를 보여주세요. `availableStaff`에 사람이 있는데도 아무도 선택 안 하고 제출하려는 경우는 기존처럼 에러를 유지해도 되고(실수 방지), 그 판단은 자연스럽게 다듬으세요.

## 하지 말 것
- 오늘 다른 배치(PIN/사번/매트릭스, 도장+애니메이션, EDI856, VAT, 캐리어, trade파이프라인, MBO)는 이 배치와 무관하니 건드리지 마세요.
- `resolveApproverAuth`의 지점장 대리결재/HQ 관리자 직권승인/24시간 타임아웃 로직 자체는 바꾸지 마세요 — 경로만 고치는 겁니다.
- `/api/companies/branches`의 500 에러는 이 배치 범위 밖입니다(원인 미확정, 별도 조사 필요).
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. `useOfflineSyncQueue` 훅이 앱 전체에서 정확히 1개 인스턴스만 생성되는지, 리더선출 로직이 마운트 시 한 번만 도는지 코드로 확인.
4. `approval.service.ts`의 `resolveApproverAuth`가 올바른 경로를 쓰는지 확인.
5. 결재자를 아무도 선택하지 않고 기안을 제출했을 때 서버가 자동으로 대표를 결재선에 채우는지, 그 결과 문서가 대표의 "결재 대기" 목록에 정상적으로 나타나는지 코드로 확인.
6. 결과 보고: 변경된 파일과 각각 무엇이 바뀌었는지 요약.
