export function findCancelablePayment(payableDocs: any[], orderId: string) {
  const payDocs = payableDocs.filter((d: any) => d.type === "PAYMENT" && (d.ref_type === "PO_PAYMENT" || d.id.startsWith("PAY_")));
  const payRevDocs = payableDocs.filter((d: any) => d.type === "PAYMENT" && (d.ref_type === "PO_PAYMENT_REVERSAL" || d.id.startsWith("PAYREV_")));
  const revSeqs = new Set(payRevDocs.map((d: any) => d.payment_seq ?? (d.ref_id ? Number(d.ref_id.split("_").pop()) : null)).filter(Boolean));
  const revPayIds = new Set(payRevDocs.map((d: any) => d.ref_id || `PAY_${orderId}_${d.payment_seq}`).filter(Boolean));
  const unrevPayDocs = payDocs.filter((d: any) => {
    const seq = d.payment_seq ?? Number(d.id.split("_").pop());
    return !revSeqs.has(seq) && !revPayIds.has(d.id);
  });

  if (unrevPayDocs.length === 0) {
    throw Object.assign(new Error("원장 이전 지급은 전표 역분개로 처리"), { status: 409, code: "NO_CANCELABLE_PAYMENT" });
  }

  unrevPayDocs.sort((a: any, b: any) => {
    const sA = a.payment_seq ?? Number(a.id.split("_").pop()) ?? 0;
    const sB = b.payment_seq ?? Number(b.id.split("_").pop()) ?? 0;
    return sB - sA;
  });
  const targetPay = unrevPayDocs[0], targetSeq = targetPay.payment_seq ?? Number(targetPay.id.split("_").pop()) ?? 1;

  if (Number(targetPay.allocated_amount || 0) > 0) {
    throw Object.assign(new Error("이미 반제된 지급 건은 취소할 수 없습니다. 먼저 반제를 해제하세요."), { status: 409, code: "PAYMENT_ALLOCATED" });
  }

  return { targetPay, targetSeq, unrevPayDocs };
}
