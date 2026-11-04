# LANDING — 랜딩 v2 실행 순서 (결정 D4: 플랜 A + 히어로 영상 슬롯)

| 순 | 계약 | 내용 | 선행 |
|---|---|---|---|
| 1 | `LANDING-1` | 골격·토큰·모션 안전장치·히어로 목업 | — |
| 2 | `LANDING-2` | 신뢰 띠·모듈 벤토 | 1 |
| 3 | `LANDING-3` | 흐름·보안·요금·CTA·푸터 | 1 (2와 동시 가능 — 단 `LandingV2.tsx`·`landing.css` 겹침 → 직렬 권장) |
| 4 | `LANDING-4` | 재료 슬롯·미니맥스 스크립트·구 랜딩 정리·성능 | 1~3 |

- 설계: `docs/design/landing-v2/` (PLAN_ABC·PRD·SPEC·FLOW·WIREFRAME·REVIEW)
- 재료: 미니맥스 키를 로컬 `.env.local` 에 `MINIMAX_API_KEY` 로 넣고 `node scripts/landing/generate-assets.mjs --slot hero-bg` (LANDING-4 이후)
- 운영 배포는 사장님 확인 후. 배포 전 Vercel 미리보기에서 FLOW §1 직접 확인.
