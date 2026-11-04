# ROADMAP100 — 코빌원 100% 완성 실행 순서 (안티 실행용)

> 클로드가 2026-11-03 전수 조사(코드·금고 `second-brain` 저장소)로 만든 계약 묶음. 실행: 해당 파일을 `PLAN.md` 로 복사 → 안티 실행 → REPORT 확인.
> 예) `cp docs/plans/ROADMAP100/UX-1.md PLAN.md`
> 안티 사용량이 막히면 그 묶음만 클로드가 이어서 한다. 진행 현황은 `docs/plans/STATUS.md`.

## 0순위 — 돈·권한 (이미 적대 검수 끝난 금고 플랜, 미실행 확인)
| 순서 | 계약 | 위험 | 비고 |
|---|---|---|---|
| 0-1 | `SEC12_돈권한_보완12건_플랜_v2.md` G1(권한 5건) | high | 지원서 파기 API 가 대문자 role 비교라 **현 사용자 전원 403**(`src/app/api/hr/route.ts:24`) 등 |
| 0-2 | 같은 문서 G2(멱등 h0→#12→#4) → G3 → G5 → G6 | high | G4(포트원 웹훅)는 Q-4 사장님 확인 후 |

## 1순위 — 바로 실행 가능 (서로 owns 안 겹침 → 동시 실행 가능, 단 locales json·baseline.json 은 커밋 직전 `git pull --rebase`)
| 계약 | 내용 | 위험 |
|---|---|---|
| `UX-1` | 브라우저 기본 alert·confirm 40곳 → 앱 확인창·토스트 | low |
| `UX-2` | ₩ 18곳, 라우터 우회 이동, 이미지 alt, 초대 메일 언어 | low |
| `UX-3` | 모바일 표 가로 스크롤 41파일 | low |
| `UX-4` | 다크모드 누락 25파일 | low |
| `UX-5` | 오류·로딩 화면 없는 8구역 | low |
| `BUG-1` | 작은 버그 4건 | low |
| `EDI-1` | EDI 상태 표시 실제화 + 운영 VAN 가짜 전송 차단 | medium |
| `DOC-1` | ERP_ROADMAP 실제 기준 재집계 | low |
| `AUDIT-1` | 금고 10-22 검수 미해결 재확인분(정지계정 토큰·헬스 노출·가짜 65%·인메모리 레이트리밋·공지 메뉴·고아 코드) | high |

## 2순위 — 하나씩
| 계약 | 내용 | 위험 |
|---|---|---|
| `SEC-5R` | 운영 500 났던 SEC-5 재적용(원인 turbopack.root 제거) — **Vercel 미리보기 확인 후에만 main** | high |
| `LINT-9` | ESLint 9 + react-hooks 규칙 | medium |
| `UX-7` | 회색 계열 통일 기준안(문서만) → 승인 후 UX-7b | low |

## 2순위-B — 관리자 통합 이후
| 계약 | 내용 | 위험 |
|---|---|---|
| `MERGE-ADMIN-2` | 공통 코드 `packages/core` 한 벌·설정 경로 상수(데이터 이전 없음) | high |
| `CFG-UNIFY-2` | 설정 컬렉션 이름 통일 1단계(운영 데이터 — 단계마다 사장님 확인) | high |

## 3순위 — 설계 먼저(4문서) → 클로드 검수 → 구현 계약
| 계약 | 내용 |
|---|---|
| `BANK-1`→`BANK-2` | 은행 거래내역 CODEF 자동수집(설계 완료 `docs/design/bank-codef/`, 약관 문구 승인 후 플래그 켬) |
| `HTAX-0`→`HTAX-1`→`HTAX-2` | 홈택스 부가세(설계 완료 `docs/design/hometax-vat/`, 추천 팝빌 수집 — HTAX-0 엑셀 결함은 1순위로 바로 실행 가능) |
| `PORTAL-0` | 고객 조회 포털 설계서 반입(사장님 PC) → 클로드가 화면 계약 |
| 랜딩 v2 | `docs/design/landing-v2/PLAN_ABC.md` 에서 사장님이 A/B/C 선택 → 클로드가 4문서 + LANDING-1~4 |

## 클로드 클라우드 세션에서 진행 중/완료(참고)
- TI-3 세금계산서 팝빌 발행 흐름 연결, LINE-B5+B6(시험 분할·패키지 정리) — 작업자 실행 중
- T-7c 신용장 화면·메뉴 — 완료(535192c)

## 관리자에서 켜기만 하면 되는 것 (코드 완료)
웹훅(`customer_webhook`), 공개 API(`public_api`), 자동결제(`isAutoPayReady`), 무역서류 인식(`isTradeDocReady`), EDI SFTP 중계(`edi_relay_enabled`·`edi_relay_url`·`edi_relay_hmac_secret`), 팝빌·CODEF 키

## 마지막 단계 — 번역 (사장님 지시: 작업 중 문구가 바뀌므로 맨 끝에 한 번)
| 계약 | 내용 | 위험 |
|---|---|---|
| `I18N-FINAL` | 하드코딩 한글 581건 t() 전환 + en·ja·zh 약 860건씩 한국어로 오염된 값 번역 + 오염 원인 `sync_i18n_keys.js` 수정 | low |

> 그 전까지 모든 계약은 새 문구 키를 **ko.json 에만** 넣는다.

## 사장님 결정 필요
1. 랜딩 v2 플랜 A/B/C (추천 A+B 히어로)
2. EDI VAN 사업자 선정(KTNET·한국무역정보통신·LG U+ 등) — 정해야 VAN 실전송 설계 가능
3. 은행 자동수집 추가 시 DPA·개인정보처리방침 재수탁자 문구 변경
4. 로드맵 미구현 18개 모듈 우선순위(`BACKLOG.md`)
5. SEC12 G4 — 포트원 콘솔 웹훅 URL 이 고객앱/관리앱 어느 쪽인지(Q-4)
