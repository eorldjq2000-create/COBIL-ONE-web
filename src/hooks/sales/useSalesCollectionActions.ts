import { useRef } from 'react';
import type React from 'react';
import { toast } from 'sonner';
import { toKstDateString } from '@/lib/kst';
import { buildFxPayloadFields } from '@/components/sales/fxCollection.logic';

interface SalesCollectionActionParams { [key: string]: any; }

export function useSalesCollectionActions(params: SalesCollectionActionParams) {
  const {
    apiFetch,
    appUser,
    colForm,
    loadCollections,
    setColForm,
    setIsSubmittingCollection,
    setShowCollectionForm,
  } = params;

  const idempotencyKeyRef = useRef<string | null>(null);
  const lastFingerprintRef = useRef<string | null>(null);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code) return;
    if (!colForm.client || !colForm.amount || !colForm.date) {
      toast.error("필수 항목을 입력해주세요.");
      return;
    }

    let fxPayload: Record<string, any> | null = null;
    try {
      fxPayload = buildFxPayloadFields(colForm);
    } catch (err: any) {
      toast.error(err?.message || "외화 입력 정보를 확인해주세요.");
      return;
    }

    const payload = {
      client: colForm.client,
      client_id: colForm.client_id || undefined,
      amount: Number(colForm.amount),
      date: colForm.date,
      method: colForm.method,
      memo: colForm.memo,
      ...(fxPayload ?? {}),
    };

    const fingerprint = JSON.stringify(payload);
    if (!idempotencyKeyRef.current || lastFingerprintRef.current !== fingerprint) {
      idempotencyKeyRef.current = crypto.randomUUID();
      lastFingerprintRef.current = fingerprint;
    }

    setIsSubmittingCollection(true);
    try {
      let openItemId = colForm.debit_open_item_id || colForm.client_id || '';
      if (!colForm.debit_open_item_id && colForm.client_id) {
        const oiRes = await apiFetch(`/api/v2/r/open-items?party_id=${encodeURIComponent(colForm.client_id)}`).catch(() => null);
        if (oiRes?.ok) {
          const oiData = await oiRes.json().catch(() => ({}));
          if (Array.isArray(oiData.rows) && oiData.rows[0]?.id) {
            openItemId = oiData.rows[0].id;
          }
        }
      }

      const res = await apiFetch('/api/v2/r/open-item-allocations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          debit_open_item_id: openItemId,
          credit_open_item_id: colForm.credit_open_item_id || openItemId,
          amount_krw: String(Math.round(Number(colForm.amount))),
          allocated_on: colForm.date,
          idempotency_key: idempotencyKeyRef.current,
          payload,
        }),
      });

      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        if (res.status === 409 && resData.code === 'IDEMPOTENCY_KEY_REUSED') {
          toast.error("직전 요청이 처리됐을 수 있습니다. 목록을 확인하세요");
          idempotencyKeyRef.current = crypto.randomUUID();
          lastFingerprintRef.current = null;
          return;
        }
        if (res.status === 403) {
          toast.error(typeof resData.error === 'string' ? resData.error : resData.error?.message || '접근 권한이 없습니다.');
          return;
        }
        throw new Error(typeof resData.error === 'string' ? resData.error : resData.error?.message || '수금 처리 중 오류가 발생했습니다.');
      }

      if (typeof loadCollections === 'function') {
        await loadCollections();
      }

      idempotencyKeyRef.current = null;
      lastFingerprintRef.current = null;
      toast.success("수금 기록이 성공적으로 등록되었습니다.");
      setShowCollectionForm(false);
      setColForm({
        client: "",
        client_id: "",
        amount: "",
        date: toKstDateString(),
        memo: "",
        method: "통장입금",
        is_fx: false,
        currency: 'USD',
        foreign_amount: '',
        booking_rate: '',
        settlement_rate: '',
      });
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message || "등록 실패");
    } finally {
      setIsSubmittingCollection(false);
    }
  };

  const handleDeleteCollection = async (id: string) => {
    if (!appUser?.company_code) return;
    if (!confirm("이 수금 기록을 삭제하시겠습니까?")) return;
    try {
      const res = await apiFetch(`/api/v2/r/payments/${id}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        throw new Error(resData.error || '삭제 실패');
      }
      toast.success("수금 기록이 삭제되었습니다.");
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "삭제 실패");
    }
  };

  return { handleCreateCollection, handleDeleteCollection };
}
