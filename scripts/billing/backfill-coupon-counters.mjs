/**
 * scripts/billing/backfill-coupon-counters.mjs
 * 쿠폰 카운터 정합성 복구 백필 스크립트
 * 
 * 기본 실행은 dry-run 모드로 동작하며, --apply 플래그가 없으면 Firestore 쓰기를 수행하지 않습니다.
 * 
 * 실행 방법 (주의: 계약에 따라 작성만 하고 실행하지 않음):
 *   node scripts/billing/backfill-coupon-counters.mjs          # dry-run
 *   node scripts/billing/backfill-coupon-counters.mjs --apply  # 실제 반영
 */

import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function main() {
  const isApply = process.argv.includes('--apply');
  console.log(`[Coupon Counters Backfill] Mode: ${isApply ? 'APPLY (실제 쓰기)' : 'DRY-RUN (쓰기 0)'}`);

  const email = process.env.FIREBASE_CLIENT_EMAIL;
  const rawKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!email || !rawKey) {
    console.error('Firebase 자격증명이 .env.local에 설정되어 있지 않습니다.');
    process.exit(1);
  }

  const key = rawKey.replace(/\\n/g, '\n');
  const app = getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        credential: cert({
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'my-db-e82f3',
          clientEmail: email,
          privateKey: key,
        }),
      });

  const db = getFirestore(app);

  // 1. CouponRedemptions 중 ACTIVE 상태만 조회
  const redemptionsSnap = await db
    .collection('CouponRedemptions')
    .where('status', '==', 'ACTIVE')
    .get();

  console.log(`총 ${redemptionsSnap.docs.length}건의 ACTIVE CouponRedemptions 조회 완료.`);

  // 2. 쿠폰별 및 회사별 카운트 집계
  // countsMap: couponCode -> { total: number, companies: { [company_code]: number } }
  const countsMap = new Map();

  for (const doc of redemptionsSnap.docs) {
    const data = doc.data() || {};
    const rawCode = data.coupon_code || data.code;
    const company = data.company_code;

    if (!rawCode) continue;
    const code = String(rawCode).trim().toUpperCase();

    if (!countsMap.has(code)) {
      countsMap.set(code, { total: 0, companies: {} });
    }

    const item = countsMap.get(code);
    item.total += 1;
    if (company) {
      item.companies[company] = (item.companies[company] || 0) + 1;
    }
  }

  // 3. Coupons 컬렉션과 대조 및 차이점 분석
  const couponsSnap = await db.collection('Coupons').get();
  console.log(`총 ${couponsSnap.docs.length}건의 Coupons 문서와 대조 시작.`);

  let diffCount = 0;
  let writeCount = 0;

  for (const cDoc of couponsSnap.docs) {
    const code = cDoc.id.trim().toUpperCase();
    const cData = cDoc.data() || {};
    const recordedTotal = Number(cData.redemption_count || 0);
    const recordedCompanies = (cData.company_redemptions || {});

    const actual = countsMap.get(code) || { total: 0, companies: {} };

    let hasDiff = false;
    if (recordedTotal !== actual.total) {
      hasDiff = true;
    }

    const allCompanies = new Set([
      ...Object.keys(recordedCompanies),
      ...Object.keys(actual.companies),
    ]);

    for (const comp of allCompanies) {
      const rec = Number(recordedCompanies[comp] || 0);
      const act = Number(actual.companies[comp] || 0);
      if (rec !== act) {
        hasDiff = true;
        break;
      }
    }

    if (hasDiff) {
      diffCount++;
      console.log(`[Diff Detected] 쿠폰: ${code}`);
      console.log(`  총 사용 횟수: 기록됨(${recordedTotal}) vs 실제 ACTIVE(${actual.total})`);
      console.log(`  회사별 사용 횟수: 기록됨(${JSON.stringify(recordedCompanies)}) vs 실제(${JSON.stringify(actual.companies)})`);

      if (isApply) {
        await cDoc.ref.update({
          redemption_count: actual.total,
          company_redemptions: actual.companies,
          updated_at: new Date(),
        });
        writeCount++;
        console.log(`  -> 업데이트 완료.`);
      }
    }
  }

  console.log('----------------------------------------------------');
  console.log(`검사 완료: 발견된 불일치 쿠폰 ${diffCount}건.`);
  console.log(`수행된 쓰기: ${writeCount}건 (${isApply ? 'APPLY 모드' : 'DRY-RUN 모드로 쓰기 없음'}).`);
}

main().catch((err) => {
  console.error('백필 스크립트 실행 중 오류:', err);
  process.exit(1);
});
