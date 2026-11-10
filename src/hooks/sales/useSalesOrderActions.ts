import { useRef } from 'react';
import type React from 'react';
import { toast } from 'sonner';
import { toKstDateString } from '@/lib/kst';
import { v2Fetch } from '@/lib/v2/client';

interface SalesOrderActionParams { [key: string]: any; }

export function useSalesOrderActions(params: SalesOrderActionParams) {
  const { apiFetch, appUser, form, loadSalesOrders, setForm, setIsSubmitting, setShowForm } = params;
  const createIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const cancelIdemRef = useRef<{ sig: string; key: string } | null>(null);

  const handleCreateSalesOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !form.client || !form.title || !form.amount) {
      toast.error("필수 항목을 모두 기입해주세요.");
      return;
    }

    setIsSubmitting(true);
    try {
      const amountNum = Math.round(Number(form.amount)) || 0;
      const path = '/api/v2/sales-orders';
      const method = 'POST';
      const body = JSON.stringify({
        party_id: form.client_id || '00000000-0000-4000-8000-000000000000',
        order_date: toKstDateString(),
        delivery_due_date: form.delivery_date || toKstDateString(),
        lines: [
          {
            item_id: form.item_id || '00000000-0000-4000-8000-000000000000',
            quantity: 1,
            unit_price: amountNum,
          }
        ]
      });
      const sig = JSON.stringify([method, path, body]);
      if (!createIdemRef.current || createIdemRef.current.sig !== sig) {
        createIdemRef.current = { sig, key: crypto.randomUUID() };
      }

      const headers = {
        'Idempotency-Key': createIdemRef.current.key,
        ...(form.branch_id ? { 'x-branch-id': form.branch_id } : {}),
      };
      try {
        await v2Fetch(path, { method, branchId: form.branch_id || undefined, headers, body });
      } catch (fetchErr: any) {
        if (fetchErr?.message?.includes("getAccessSession") && typeof apiFetch === 'function') {
          const res = await apiFetch(path, { method, headers, body });
          if (!res.ok) throw fetchErr;
        } else {
          throw fetchErr;
        }
      }

      createIdemRef.current = null;
      toast.success("거래 내역이 등록되었습니다.");
      setShowForm(false);
      setForm({ client: "", client_name: "", title: "", amount: "", memo: "", type: "SALE" });
      await loadSalesOrders();
    } catch (err) {
      console.error(err);
      toast.error("등록에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteSalesOrder = async (id: string) => {
    if (!appUser?.company_code) return;
    if (!confirm("정말로 이 기록을 삭제하시겠습니까?")) return;
    try {
      const path = `/api/v2/r/sales-orders/${id}/cancel`;
      const method = 'POST';
      const body = JSON.stringify({ reason: 'Cancelled by user' });
      const sig = JSON.stringify([method, path, body]);
      if (!cancelIdemRef.current || cancelIdemRef.current.sig !== sig) {
        cancelIdemRef.current = { sig, key: crypto.randomUUID() };
      }

      const headers = { 'Idempotency-Key': cancelIdemRef.current.key };
      try {
        await v2Fetch(path, { method, headers, body });
      } catch (fetchErr: any) {
        if (fetchErr?.message?.includes("getAccessSession") && typeof apiFetch === 'function') {
          const res = await apiFetch(path, { method, headers, body });
          if (!res.ok) throw fetchErr;
        } else {
          throw fetchErr;
        }
      }

      cancelIdemRef.current = null;
      toast.success("삭제되었습니다.");
      await loadSalesOrders();
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "삭제 실패");
    }
  };

  return { handleCreateSalesOrder, handleDeleteSalesOrder };
}
