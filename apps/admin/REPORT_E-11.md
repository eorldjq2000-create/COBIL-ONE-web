# E-11 EDI 구축비 대기열 + 릴레이 3키 superAdmin 게이트 구현 보고서

## 1. 개요 및 사전 검사
- A-PX 선행 합류 검사 (`grep -c parcelConfigPolicy src/app/api/admin/system-config/route.ts`): 1 (통과)
- A-E7 인덱스 선행 합류 검사 (`grep -c "EdiPartners" firestore.indexes.json`): 3 (통과)

## 2. system-config/route.ts 줄 수 변화
- 변경 전: 198줄
- 변경 후: 190줄 (기준선 199줄 이하 엄격 준수)
- 조치: `NON_SECRET` 및 `maskConfigData`를 `src/lib/systemConfigFields.ts`로 분리하여 줄 수 여유 확보

## 3. 항목별 구현 및 검증 결과
1. **systemConfigFields.ts & test**: `NON_SECRET`에 `edi_relay_enabled` 포함, `edi_relay_url`·`edi_relay_hmac_secret` 미포함, 마스킹 로직 분리 및 단위 테스트 완료.
2. **ediRelayPolicy.ts & test**: 순수 정책 함수 구현. `touchesEdiRelay`, `validateEdiRelayUrl`, `validateEdiRelayConfig` 구현 및 브라우저 호환(Node 내장 모듈 미사용).
3. **system-config/route.ts**: superAdmin 권한 게이트 추가(touchesEdiRelay 체크 시 비-superAdmin 403), URL 및 Secret 유효성 검사, 190줄로 압축 없이 유지.
4. **system-config/route.edi.test.ts**: 일반 관리자 403 차단, clearFields 방어(enabled는 400, url/secret은 403), superAdmin 검증, 마스킹 노출 방지 등 전수 검증.
5. **ediRelayPolicy.test.ts**: URL 허용/거부 변형, Secret 경계값, enable 타입 검증 완료.
6. **ediSetupFeePolicy.ts & test**: `FEE_STATES`, `isFeeState`, `checkFeeTransition`(9개 조합 및 LIVE 방어), `companyCodeOf`, `toSetupFeeRow` 민감 정보 누수 차단 완료.
7. **GET /api/admin/edi-setup-fees**: superAdmin 전용 403, view 파라미터(queue, anomaly, all) 쿼리, 카운트 계산, 회사명 매핑, 정렬 완료.
8. **PATCH /api/admin/edi-setup-fees/[cc]/[partnerId]**: superAdmin 전용 403, 레이트리밋(30회/60초), 트랜잭션 내 상태 전이 원자적 검증, 되돌리기 시 사유(1~200자) 필수, LIVE 시 PAID 되돌리기 409 차단, 변경 시에만 감사 로그 기록.
9. **구축비 라우트 시험 (route.test.ts & [cc]/[partnerId]/route.test.ts)**: 읽기-쓰기 순서 강제 Mock 트랜잭션 기반 전수 테스트, 동시성 경합 재시도 테스트 통과.
10. **setupFeeRows.logic.ts & test**: 상태별 버튼 라벨(청구함, 입금 확인, 되돌리기), LIVE 상태 비활성화, 되돌리기 사유/메모 검증, KST 날짜 포맷 완료.
11. **useEdiSetupFees.ts**: Admins 문서 실시간 구독 기반 superAdmin 판정, Bearer 토큰 호출, 상태 변경 및 토스트 피드백 연동.
12. **SetupFeeTable.tsx & page.tsx**: 인라인 되돌리기 사유 입력 UI, 메모 토글, 탭별(대기열/이상/전체) 카운트 표시, 최고관리자 외 안내 문구, 사이드바 NavItem 추가 완료.
13. **ediRelayForm.logic.ts & test**: 페이로드 생성, 변경점 추적, URL 오류 한국어 메시지, 저장 가능 조건 검증 완료.
14. **useEdiRelaySettings.ts & EdiRelayCard.tsx & page.tsx**: 시스템 API 화면 내 카드 마운트(`<ParcelProviderCard />` 직후), 독립 훅 연동, 패스워드 마스킹 완료.
15. **Sidebar.tsx**: `/edi-setup-fees` 메뉴 항목 추가 (CreditCard 아이콘).

## 4. URL 거부 변형 결과표
| URL 변형 케이스 | 기대 결과 | 판정 이유 (UrlReason) |
| :--- | :---: | :--- |
| `http://relay.example.com` | 거부 (400) | `NOT_HTTPS` (http 프로토콜 불허) |
| `ftp://x.com` | 거부 (400) | `NOT_HTTPS` |
| `javascript:alert(1)` | 거부 (400) | `NOT_HTTPS` |
| `//relay.example.com` | 거부 (400) | `PARSE` |
| `https://127.0.0.1` | 거부 (400) | `IP_LITERAL` (IP 주소 직접 입력 금지) |
| `https://10.0.0.5` | 거부 (400) | `IP_LITERAL` |
| `https://192.168.1.1` | 거부 (400) | `IP_LITERAL` |
| `https://172.16.0.1` | 거부 (400) | `IP_LITERAL` |
| `https://169.254.169.254` | 거부 (400) | `IP_LITERAL` |
| `https://[::1]` | 거부 (400) | `IP_LITERAL` (IPv6 리터럴 불허) |
| `https://[fd00::1]` | 거부 (400) | `IP_LITERAL` |
| `https://2130706433` | 거부 (400) | `IP_LITERAL` (정수형 IP 점진 변환 차단) |
| `https://0x7f.1` | 거부 (400) | `IP_LITERAL` |
| `https://0177.0.0.1` | 거부 (400) | `IP_LITERAL` |
| `https://localhost` | 거부 (400) | `LOCAL_HOST` |
| `https://a.localhost` | 거부 (400) | `LOCAL_HOST` |
| `https://relay` | 거부 (400) | `SINGLE_LABEL` (도메인 단일 라벨 불허) |
| `https://relay.local` | 거부 (400) | `PRIVATE_SUFFIX` (사설 도메인 불허) |
| `https://relay.internal` | 거부 (400) | `PRIVATE_SUFFIX` |
| `https://user:pw@relay.example.com` | 거부 (400) | `USERINFO` (계정 정보 포함 불허) |
| `https://relay.example.com/?a=1` | 거부 (400) | `QUERY_OR_HASH` (쿼리 스트링 불허) |
| `https://relay.example.com#x` | 거부 (400) | `QUERY_OR_HASH` (해시 프래그먼트 불허) |
| 2049자 URL | 거부 (400) | `TOO_LONG` (2048자 초과) |
| `https://edi-relay.example.com` | 허용 (200) | 정상 공인 도메인 https |
| `HTTPS://Relay.Example.COM:8443/v1` | 허용 (200) | 포트 및 경로 포함 정상 허용 |
| `https://relay.example.com.` | 허용 (200) | FQDN 후행 점 정상 처리 |

## 5. Verify 실행 결과 (끝 10줄)
```
[line-guard] 현재 200줄 초과 파일 개수: 25 (기준선: 26)
[line-guard] 안내: 200줄 초과 파일 개수(25)가 기준선(26)보다 적습니다. 기준선을 25로 낮출 수 있습니다.
[kst-guard] 실측치: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0
[kst-guard] 기준선: A=0, B=0, C=0
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Indexes Parity] PASS: firestore.indexes.json 두 사본이 일치합니다. (인덱스 73개, 오버라이드 10개)
idx OK
Test Files  42 passed (42)
Tests  351 passed (351)
Duration  2.67s
```
