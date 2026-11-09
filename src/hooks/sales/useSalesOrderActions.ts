import type React from 'react';
import { toast } from 'sonner';
import { toKstDateString } from '@/lib/kst';

interface SalesOrderActionParams { [key: string]: any; }

export function useSalesOrderActions(params: SalesOrderActionParams) {
  const { apiFetch, appUser, form, loadSalesOrders, setForm, setIsSubmitting, setShowForm } = params;

  const handleCreateSalesOrder = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!appUser?.company_code || !form.client || !form.title || !form.amount) {
        toast.error("필수 항목을 모두 기입해주세요.");
        return;
      }
  
      setIsSubmitting(true);
      try {
        const amountNum = Math.round(Number(form.amount)) || 0;
      const idempotencyKey = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : '00000000-0000-4000-8000-000000000000';

      const payload = {
        idempotency_key: idempotencyKey,
        client_id: form.client_id || form.client,
        client_name: form.client_name || form.client,
        branch_id: form.branch_id || appUser?.branch || "본사",
        delivery_date: form.delivery_date || toKstDateString(),
        ...(form.memo ? { memo: form.memo } : {}),
        items: [
          {
            item_id: form.item_id || null,
            item_name: form.title,
            quantity: 1,
            price: amountNum,
            total_price: amountNum
          }
        ]
      };

      const res = await apiFetch('/api/v2/sales-orders', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
          ...(form.branch_id ? { 'x-branch-id': form.branch_id } : {}),
        },
        body: JSON.stringify({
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
        })
      });
  
        if (!res.ok) {
          throw new Error('영업 주문 처리 중 오류가 발생했습니다.');
        }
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
        const res = await apiFetch(`/api/v2/r/sales-orders/${id}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason: 'Cancelled by user' }),
        });
        if (!res.ok) {
          const resData = await res.json().catch(() => ({}));
          throw new Error(resData.error || '삭제 실패');
        }
        toast.success("삭제되었습니다.");
        await loadSalesOrders();
      } catch (e: any) {
        console.error(e);
        toast.error(e.message || "삭제 실패");
      }
    };

  return { handleCreateSalesOrder, handleDeleteSalesOrder };
}
