import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { checkWritePermission } from "@/utils/permissions";
import { createApprovalRequest } from "@/services/approval/approvalCreation";
import { apiError } from "@/lib/apiErrorResponse";

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    const body = await request.json().catch(() => ({}));
    const { card_transaction_id } = body;

    if (!card_transaction_id || typeof card_transaction_id !== 'string') {
      return NextResponse.json(
        { error: "card_transaction_id가 필요합니다." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const txRef = db
      .collection("Companies")
      .doc(company_code)
      .collection("CardTransactions")
      .doc(card_transaction_id);

    // 권한 사전 검증 (소유자가 아닌 경우 canWriteFinance 여부 확인)
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite =
      isMasterOrAdmin ||
      (await checkWritePermission(uid, company_code, "canWriteFinance", db));

    // 트랜잭션으로 거래 검증 및 CLAIMING 선점
    let txInfo: {
      merchantName: string;
      approvedAt: string;
      cardLast4: string;
      finalAmount: number;
      accountCode: string | null;
    };

    try {
      txInfo = await db.runTransaction(async (transaction) => {
        const txSnap = await transaction.get(txRef);
        if (!txSnap.exists) {
          const err: any = new Error("해당 카드 거래 내역을 찾을 수 없습니다.");
          err.status = 404;
          throw err;
        }

        const txData = txSnap.data() || {};

        // 거래 소유자 확인 (문서의 uid / owner / requester_uid 필드가 호출자이거나, canWriteFinance 권한자)
        const isOwner =
          txData.uid === uid ||
          txData.owner === uid ||
          txData.requester_uid === uid;

        if (!isOwner && !canWrite) {
          const err: any = new Error("해당 카드 거래에 대한 결재 기안 권한이 없습니다. (소유자 또는 canWriteFinance 필요)");
          err.status = 403;
          throw err;
        }

        // 취소된 거래는 409
        if (txData.cancel_status === 'CANCELLED') {
          const err: any = new Error("취소된 카드 거래는 지출결의서를 기안할 수 없습니다.");
          err.status = 409;
          throw err;
        }

        // claimStatus가 APPROVAL_NEEDED가 아니면 409
        const claimStatus = txData.claimStatus || 'APPROVAL_NEEDED';
        if (claimStatus !== 'APPROVAL_NEEDED') {
          const err: any = new Error("이미 청구되었거나 결재가 필요하지 않은 거래입니다.");
          err.status = 409;
          throw err;
        }

        // 금액 계산: 부분취소면 거래금액 - 취소액
        const rawAmount = Number(txData.amount) || 0;
        const cancelAmount = Number(txData.cancel_amount) || 0;
        const finalAmount = rawAmount - cancelAmount;

        // 청구 금액(금액 - 취소액) <= 0 이면 409 및 쓰기 0
        if (finalAmount <= 0) {
          const err: any = new Error("청구 금액이 0원 이하인 거래는 지출결의서를 기안할 수 없습니다.");
          err.status = 409;
          throw err;
        }

        // 트랜잭션 내에서 거래 상태를 CLAIMING으로 선점 변경
        transaction.update(txRef, {
          claimStatus: 'CLAIMING',
          updated_at: FieldValue.serverTimestamp(),
        });

        // 카드 번호 끝 4자리 추출
        const rawCardNo = String(txData.card_no || '');
        const cleanCardNo = rawCardNo.replace(/[^0-9]/g, '');
        const cardLast4 = cleanCardNo.length >= 4 ? cleanCardNo.slice(-4) : (rawCardNo.slice(-4) || '****');

        const merchantName = txData.merchant_name || '일반 가맹점';
        const approvedAt = txData.approved_at || '-';

        // 거래의 account_code가 8xx 비용 계정이면 전달
        let accountCode: string | null = null;
        if (txData.account_code) {
          const codeStr = String(txData.account_code);
          if (codeStr.startsWith('8')) {
            accountCode = codeStr;
          }
        }

        return {
          merchantName,
          approvedAt,
          cardLast4,
          finalAmount,
          accountCode,
        };
      });
    } catch (txErr: any) {
      if (txErr.status) {
        return NextResponse.json(
          { error: txErr.message },
          { status: txErr.status }
        );
      }
      return apiError(txErr);
    }

    const title = `[법인카드] ${txInfo.merchantName}`;
    const content = `승인일시: ${txInfo.approvedAt}\n카드번호(끝 4자리): ${txInfo.cardLast4}\n가맹점: ${txInfo.merchantName}`;
    const idempotencyKey = `card-claim-${card_transaction_id}`;

    let result: { id: string };
    try {
      // 지출결의서 기안 생성
      result = await createApprovalRequest(
        company_code,
        {
          doc_type: '지출결의서',
          title,
          amount: txInfo.finalAmount,
          content,
          account_code: txInfo.accountCode,
          idempotency_key: idempotencyKey,
        },
        uid,
        { cardTransactionId: card_transaction_id }
      );
    } catch (createErr: any) {
      // 기안 실패 시 거래 문서를 APPROVAL_NEEDED 로 되돌리고 오류 응답
      await txRef.update({
        claimStatus: 'APPROVAL_NEEDED',
        updated_at: FieldValue.serverTimestamp(),
      }).catch(() => {});
      const status = createErr.status || 500;
      return apiError(createErr, createErr.message || "지출결의서 기안 생성 중 오류가 발생했습니다.", status);
    }

    // 기안 성공 뒤 거래 문서 갱신 (APPROVAL_PENDING 및 approval_doc_id)
    await txRef.update({
      claimStatus: 'APPROVAL_PENDING',
      approval_doc_id: result.id,
      updated_at: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      approval_id: result.id,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
