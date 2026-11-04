import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { FieldValue } from 'firebase-admin/firestore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRICE_FIELDS = new Set([
  'priceCore',
  'priceScm',
  'priceFinance',
  'priceSales',
  'priceProduction',
  'priceHr',
  'priceApproval',
  'priceQms',
  'pricePerToken',
  'addon_hometax_monthly',
  'addon_bank_monthly_per_account',
  'tax_invoice_tokens_per_issue',
]);

const DISCOUNT_FIELDS = new Set([
  'discountCore',
  'discountScm',
  'discountFinance',
  'discountSales',
  'discountProduction',
  'discountHr',
  'discountApproval',
  'discountQms',
  'discountToken1k',
  'discountToken3k',
  'discountToken5k',
]);

const SEAT_INCLUDED_FIELDS = new Set([
  'seatIncludedCore',
  'seatIncludedScm',
  'seatIncludedFinance',
  'seatIncludedSales',
  'seatIncludedProduction',
  'seatIncludedHr',
  'seatIncludedApproval',
  'seatIncludedQms',
]);

const SEAT_PRICE_FIELDS = new Set([
  'seatPriceCore',
  'seatPriceScm',
  'seatPriceFinance',
  'seatPriceSales',
  'seatPriceProduction',
  'seatPriceHr',
  'seatPriceApproval',
  'seatPriceQms',
]);

export async function POST(request: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  if (!adminSession.superAdmin) {
    return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can modify pricing settings.', 403);
  }

  try {
    const body = await request.json().catch(() => ({}));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return createErrorResponse('INVALID_REQUEST: Body must be an object.', 400);
    }

    const keys = Object.keys(body);
    if (keys.length === 0) {
      return createErrorResponse('INVALID_REQUEST: No pricing fields provided.', 400);
    }

    const validatedData: Record<string, number> = {};

    for (const key of keys) {
      const val = body[key];
      if (typeof val !== 'number' || isNaN(val)) {
        return createErrorResponse(`INVALID_REQUEST: '${key}' must be a valid number.`, 400);
      }

      if (PRICE_FIELDS.has(key)) {
        if (val < 0) {
          return createErrorResponse(`INVALID_REQUEST: Price '${key}' cannot be negative.`, 400);
        }
        validatedData[key] = val;
      } else if (DISCOUNT_FIELDS.has(key)) {
        if (val < 0 || val > 100) {
          return createErrorResponse(`INVALID_REQUEST: Discount '${key}' must be between 0 and 100.`, 400);
        }
        validatedData[key] = val;
      } else if (SEAT_INCLUDED_FIELDS.has(key)) {
        if (!Number.isInteger(val) || val < 0 || val > 1000) {
          return createErrorResponse(`INVALID_REQUEST: Seat included '${key}' must be an integer between 0 and 1000.`, 400);
        }
        validatedData[key] = val;
      } else if (SEAT_PRICE_FIELDS.has(key)) {
        if (!Number.isInteger(val) || val < 0 || val > 1000000) {
          return createErrorResponse(`INVALID_REQUEST: Seat price '${key}' must be an integer between 0 and 1000000.`, 400);
        }
        validatedData[key] = val;
      } else {
        return createErrorResponse(`INVALID_REQUEST: Unknown field '${key}'.`, 400);
      }
    }

    const pricingRef = adminDb.collection('SystemConfig').doc('Pricing');

    // 인상 판정: 기존 가격과 비교
    let autoPayCompanies = 0;
    let isIncrease = false;
    try {
      const existingDoc = await pricingRef.get();
      if (existingDoc.exists) {
        const existing = existingDoc.data() || {};
        for (const key of keys) {
          const prev = existing[key];
          const next = validatedData[key];
          if (typeof prev === 'number' && typeof next === 'number') {
            if (PRICE_FIELDS.has(key) && next > prev) {
              isIncrease = true;
              break;
            }
            if (DISCOUNT_FIELDS.has(key) && next < prev) {
              isIncrease = true;
              break;
            }
          }
        }
        if (isIncrease) {
          const countSnap = await adminDb
            .collection('Companies')
            .where('billing.auto_pay', '==', true)
            .count()
            .get();
          autoPayCompanies = countSnap.data().count;
        }
      }
    } catch {
      // 집계 실패는 저장을 막지 않음
    }

    await pricingRef.set(
      {
        ...validatedData,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await logAuditEvent('UPDATE_PRICING', adminSession, validatedData);

    return NextResponse.json({
      success: true,
      updated: validatedData,
      ...(isIncrease ? { auto_pay_companies: autoPayCompanies } : {}),
    });
  } catch (error: any) {
    console.error('Error saving pricing settings:', error);
    return createErrorResponse(error.message || 'Failed to save pricing', 500);
  }
}
