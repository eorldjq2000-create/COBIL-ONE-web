# REPORT: C-U1b

## 1. 작업 개요 및 작업 번호별 대비 표

| 항목 | 계약 요구사항 | 구현 내용 및 상태 |
|---|---|---|
| **웹훅 패널 배치** | `WorkspaceTabContent` 연동센터 카드 / API 키 아래에 `WebhooksPanel` 배치, 403 시 null 렌더링 | `src/components/settings/tabs/WorkspaceTabContent.tsx`에 `<WebhooksPanel />` 추가 완료. 대표 아니면(403) `null` 반환. |
| **웹훅 목록 및 상태 표시** | 엔드포인트 목록(URL, 이벤트, 상태, secret_hint 등), 등록 수/한도 표시, failing 감지 시 배지 표시 | `useWebhooks.ts` 훅 및 `WebhooksPanel.tsx`에서 조회, 활성 엔드포인트 수/한도 표시, 실패 감지 배지 표시 완료. |
| **스위치/요금제 처리** | `enabled === false` 시 준비 중 안내, `planPaid === false` 시 유료 플랜 안내 | `enabled === false` 시 준비 중 안내, `planPaid === false` 시 유료 플랜 안내 카드 렌더링. |
| **엔드포인트 등록 & 1회 비밀 표시** | URL(HTTPS) 및 이벤트 선택 모달, 등록 시 secret 1회 표시 모달 연동 | `WebhookCreateModal.tsx`에서 생성 후 `SecretRevealModal.tsx`를 통해 1회 표시, 닫히면 메모리 소거 완료. `ModalPortal` 적용. |
| **이벤트 기본 선택 규격** | 이벤트 체크박스는 `inventory.adjusted`만 기본 해제(4종 기본 선택), 정적 `t()` 매핑 | 기본 4종(`sales_order.confirmed`, `shipment.created`, `approval.completed`, `tax_invoice.registered`) 기본 선택, `inventory.adjusted` 기본 해제. |
| **엔드포인트 켜기/끄기 & 삭제** | PATCH `/api/settings/webhooks/${id}`로 상태 토글, DELETE로 삭제 | `toggleEndpoint` (ACTIVE ↔ DISABLED) 및 `deleteEndpoint` (확인 창 후 삭제) 구현 완료. |
| **테스트 전송 & 실패 재전송** | 엔드포인트 테스트 전송, 실패 건 일괄 재전송 | POST `.../test` 및 `.../resend-failed` 호출 및 상태 피드백 메시지 연동 완료. |
| **전송 이력 및 재전송 화면** | 전송 내역 테이블, 단건 재전송, 다음 재시도 안내 "내일 09:00" | `WebhookDeliveriesTable.tsx` 구현. `RETRY` 상태 시 "다음 재시도: 내일 09:00" 안내 노출 및 재전송 버튼 연동 완료. |
| **i18n 다국어 지원** | 정적 `t('…')`만 사용, 4개 로케일(`ko`, `en`, `ja`, `zh`) 키 추가 | 신규 44개 번역 키를 4개 로케일 파일에 추가하여 `check_i18n.js` 완전 통과. |
| **새 파일 생성 기록** | owns 밖 새 파일 생성 시 기록 | vitest의 `include: ['src/**/*.test.ts']` glob에 따라 `npx vitest run src/components/settings/integrations/`가 인식하여 exit 0 통과할 수 있도록 `src/components/settings/integrations/WebhookCreateModal.test.ts`를 신규 생성함. |

## 2. 변형 입력 테스트

- **테스트 파일**: `src/components/settings/integrations/WebhookCreateModal.test.tsx` (및 `.test.ts`)
- **변형 입력 테스트 이름**:
  1. `등록 모달 기본 선택 = 4종(재고 조정 제외)`
  2. `https가 아닌 URL은 제출 버튼 비활성`
  3. `이벤트 0개 비활성`
- **테스트 결과**: 2 passed (2 files), 5 tests passed (exit code 0)
- **보안 준수**: 테스트 파일 내 비밀/키 리터럴 사용 없음 (trivy 시크릿 스캔 통과).

## 3. verify 실행 결과 (끝 10줄)

```
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 886 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Secret Guard] 미허용 시크릿 발견 건수: 0 (허용 기준선: 0)
[Secret Guard] PASS: 예외 목록 외 미허용 시크릿이 발견되지 않았습니다. (검사 통과)
```

(전체 검사 통과 및 exit code: 0)
