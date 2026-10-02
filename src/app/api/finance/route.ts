import { apiError } from "@/lib/apiErrorResponse";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import Big from "big.js";
import { z } from "zod";
import { calculateDepreciation } from "@/lib/finance/depreciationCalculator";
import { checkWritePermission } from "@/utils/permissions";
import { toKstDateString } from "@/lib/kst";
import { FieldValue } from "firebase-admin/firestore";
import { getPostingMode, resolveEntryStatus } from "@/lib/finance/postingMode";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";

export const dynamic = "force-dynamic";

const DepDoubleCheckSchema = z.object({
  cost: z.number().nonnegative(),
  salvage: z.number().nonnegative().default(0),
  life: z.number().positive(),
  currentYear: z.number().positive(),
  bookValuePrev: z.number().nonnegative().optional(),
  clientCalculated: z.number(),
  method: z.enum(['STRAIGHT_LINE', 'DECLINING_BALANCE']).optional().default('DECLINING_BALANCE'),
});

const DepPostSchema = z.object({
  cost: z.number().nonnegative(),
  salvage: z.number().nonnegative().default(0),
  life: z.number().positive(),
  currentYear: z.number().positive(),
  bookValuePrev: z.number().nonnegative().optional(),
  method: z.enum(['STRAIGHT_LINE', 'DECLINING_BALANCE']).optional().default('DECLINING_BALANCE'),
  description: z.string().optional(),
});

const CalcTaxPenaltySchema = z.object({
  unpaidTax: z.number().nonnegative(),
  delayDays: z.number().nonnegative(),
});

const ProcessIfrs18ClassifySchema = z.object({
  relationType: z.string().optional(),
  transactionData: z.record(z.string(), z.any()).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const adminDb = getAdminDb();
    const callerRole = auth.userData.role || '';
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    const canWrite = isMasterOrAdmin || await checkWritePermission(auth.uid, company_code, 'canWriteFinance', adminDb);
    if (!canWrite) return NextResponse.json({ error: "재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)" }, { status: 403 });

    const body = await request.json();
    const { action, payload } = body;
    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "DEPRECIATE_DOUBLE_CHECK": {
        const parsed = DepDoubleCheckSchema.safeParse(payload);
        if (!parsed.success) return NextResponse.json({ error: "Invalid payload parameters", details: parsed.error.issues }, { status: 400 });
        const { cost, salvage, life, currentYear, bookValuePrev, clientCalculated, method } = parsed.data;

        const result = calculateDepreciation({ cost, salvage, life, currentYear, bookValuePrev: bookValuePrev ?? cost, method });
        const serverCalculated = result.depreciationAmount;
        if (serverCalculated !== clientCalculated) {
          return NextResponse.json({
            success: false,
            error: `정합성 오류: 프런트 계산값(${clientCalculated})과 백엔드 검증값(${serverCalculated})이 일치하지 않습니다.`
          }, { status: 400 });
        }
        return NextResponse.json({ success: true, verifiedAmount: serverCalculated, method: result.method, rate: result.rate });
      }

      case "DEPRECIATE_POST": {
        const idempotencyKey = request.headers.get("Idempotency-Key") || request.headers.get("idempotency-key");
        if (!idempotencyKey || !/^[A-Za-z0-9-]{8,64}$/.test(idempotencyKey)) {
          return NextResponse.json({ error: "유효한 Idempotency-Key 헤더(영숫자·하이픈 8~64자)가 필요합니다." }, { status: 400 });
        }
        const parsed = DepPostSchema.safeParse(payload);
        if (!parsed.success) return NextResponse.json({ error: "Invalid payload parameters", details: parsed.error.issues }, { status: 400 });
        const { cost, salvage, life, currentYear, bookValuePrev, method, description } = parsed.data;

        const result = calculateDepreciation({ cost, salvage, life, currentYear, bookValuePrev: bookValuePrev ?? cost, method });
        const serverCalculated = result.depreciationAmount;
        if (serverCalculated <= 0) return NextResponse.json({ error: "감가상각비가 0 이하이므로 전표를 생성할 수 없습니다." }, { status: 400 });

        const idempotencyRef = companyRef.collection("System_Idempotency_Logs").doc(idempotencyKey);
        const entryRef = companyRef.collection("JournalEntries").doc();

        const postingMode = await getPostingMode(adminDb, company_code);

        const txResult = await adminDb.runTransaction(async (t) => {
          const idempSnap = await t.get(idempotencyRef);
          if (idempSnap.exists) {
            const data = idempSnap.data();
            return {
              success: true,
              journal_entry_id: data?.journal_entry_id,
              verifiedAmount: data?.amount,
              method: result.method,
              rate: result.rate,
              idempotent: true,
            };
          }

          await assertMonthOpen(adminDb, company_code, toKstDateString(), t);

          const roundedAmount = Math.round(serverCalculated);
          const entryData = {
            type: 'MANUAL',
            date: toKstDateString(),
            description: description || `법인 자산 감가상각(${result.method === 'STRAIGHT_LINE' ? '정액법' : '정률법'}) 자동 전표 (${currentYear}년차)`,
            total_amount: roundedAmount,
            lines: [
              { account_code: '818', account_name: '감가상각비', debit: roundedAmount, credit: 0 },
              { account_code: '213', account_name: '감가상각누계액', debit: 0, credit: roundedAmount },
            ],
            status: resolveEntryStatus(postingMode, 'AUTO'),
            source: 'DEPRECIATION',
            created_by: auth.uid,
            created_at: FieldValue.serverTimestamp(),
          };

          t.set(entryRef, entryData);
          t.set(idempotencyRef, {
            key: idempotencyKey,
            journal_entry_id: entryRef.id,
            amount: roundedAmount,
            created_at: FieldValue.serverTimestamp(),
            created_by: auth.uid,
          });

          return { success: true, journal_entry_id: entryRef.id, verifiedAmount: roundedAmount, method: result.method, rate: result.rate };
        });

        return NextResponse.json(txResult);
      }

      case "PROCESS_IFRS18_CLASSIFY": {
        const parsed = ProcessIfrs18ClassifySchema.safeParse(payload || {});
        const { relationType, transactionData } = parsed.success ? parsed.data : { relationType: undefined, transactionData: undefined };
        let category = "OPERATING";
        if (relationType === "Associate" || relationType === "Joint_Venture") category = "INVESTMENT";
        else if (transactionData?.is_financing_activity) category = "FINANCING";
        return NextResponse.json({ success: true, assignedCategory: category });
      }

      case "CALC_TAX_PENALTY": {
        const parsed = CalcTaxPenaltySchema.safeParse(payload);
        if (!parsed.success) return NextResponse.json({ error: "Invalid payload parameters", details: parsed.error.issues }, { status: 400 });
        const { unpaidTax, delayDays } = parsed.data;
        const tax = new Big(unpaidTax);
        const limit = tax.times(new Big("0.10"));
        const baseRate = new Big("0.03");
        const dailyRate = new Big(delayDays).times(new Big("0.00022"));
        const rawPenalty = tax.times(baseRate.plus(dailyRate));
        const finalPenalty = rawPenalty.gt(limit) ? limit : rawPenalty;

        return NextResponse.json({
          success: true,
          unpaidTax,
          delayDays,
          penaltyAmount: parseFloat(finalPenalty.toFixed(0)),
          isMaxed: rawPenalty.gt(limit)
        });
      }

      default:
        return NextResponse.json({ error: "Unsupported finance action" }, { status: 400 });
    }
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json(
        { error: `${error.month || ''}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    return apiError(error);
  }
}
