# REPORT: C-U1a

## 1. 작업 개요 및 작업 번호별 대비 표

| 항목 | 계약 요구사항 | 구현 내용 및 상태 |
|---|---|---|
| **API 키 패널 배치** | `WorkspaceTabContent` 연동센터 카드 아래에 `ApiKeysPanel` 배치, 403이면 null 렌더링 | `src/components/settings/tabs/WorkspaceTabContent.tsx`에 `<ApiKeysPanel />` 추가 완료. 403 시 `null` 반환. |
| **API 키 목록 및 한도 표시** | GET `/api/settings/api-keys`: 키 목록(이름, prefix, last4, 범위, 생성일, 만료일, 폐기 여부, 마지막 사용, 오늘 요청·읽기) + 유효 한도 | `useApiKeys.ts` 훅 및 `ApiKeysPanel.tsx`에서 조회, 마스킹 키 표기, 활성 키 수/한도 표시, 오늘 사용량 표기 완료. |
| **스위치/요금제 처리** | 스위치 꺼져 있으면 "준비 중" 안내, 미결제면 유료 플랜 안내 | `enabled === false` 시 준비 중 안내, `planPaid === false` 시 유료 플랜 안내 카드 렌더링. |
| **개발자 문서 링크** | "개발자 문서" 링크 `/openapi/v1.json` | `ApiKeysPanel.tsx` 상단에 새 탭 링크(`/openapi/v1.json`) 배치. |
| **개인정보 범위 표시** | `read:clients` 범위에 "개인정보 포함" 표시 | 생성 모달 및 패널 목록의 `read:clients` 배지에 `(개인정보 포함)` 표시. |
| **1회성 비밀 표시 모달** | `SecretRevealModal.tsx`: 토큰/비밀 1회 표시, 복사 버튼, "다시 볼 수 없음" 경고, 닫으면 상태에서 삭제 | 복사 및 닫기 구현, 닫힐 때 상위 상태에서 `createdSecret`을 `null`로 초기화하여 메모리 소거 완료. `ModalPortal` 적용. |
| **키 발급 모달** | `ApiKeyCreateModal.tsx`: 이름(1~40자), 범위, 유효기간(30/90/365일) 입력 및 발급 | `ModalPortal` 적용, 정적 `t('...')` 라벨, 폼 검증 및 생성 API 호출 완료. |
| **i18n 다국어 지원** | 정적 `t('…')`만 사용, 4개 로케일(`ko`, `en`, `ja`, `zh`) 키 추가 | 신규 28개 번역 키를 4개 로케일 파일에 추가하여 `check_i18n.js` 완전 통과. |
| **새 파일 생성 기록** | owns 밖 새 파일 생성 시 기록 | vitest의 `include: ['src/**/*.test.ts']` glob에 따라 `npx vitest run src/components/settings/integrations/`가 인식하여 exit 0 통과할 수 있도록 `src/components/settings/integrations/SecretRevealModal.test.ts`를 신규 생성함. |

## 2. 변형 입력 테스트

- **테스트 파일**: `src/components/settings/integrations/SecretRevealModal.test.ts` (및 `.test.tsx`)
- **변형 입력 테스트 이름**:
  1. `SecretRevealModal에 토큰을 넣고 렌더링 → 화면에 있음 → 닫기 → DOM에서 토큰 문자열 0개`
  2. `복사 버튼이 clipboard 목을 1회 호출`
- **테스트 결과**: 1 passed (1 file), 2 tests passed (exit code 0)
- **보안 준수**: 테스트 파일 내 비밀/키 리터럴 사용 없이 `Buffer.alloc(24, 7).toString('hex')`를 활용하여 런타임 생성.

## 3. verify 실행 결과 (끝 10줄)

```
✅ [i18n-checker] All i18n checks passed cleanly!
[Modal Portal] PASS: 883 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```

(전체 검사 통과 및 exit code: 0)
