import type React from 'react';
import { toast } from 'sonner';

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
        const res = await apiFetch('/api/trade/sales-orders', {
          method: 'POST',
          body: JSON.stringify({
            payload: {
              client: form.client,
              title: form.title,
              amount: Number(form.amount),
              memo: form.memo,
              type: form.type,
              branch_id: appUser.branch || "본사"
            }
          })
        });
  
        if (!res.ok) {
          throw new Error('영업 주문 처리 중 오류가 발생했습니다.');
        }
        toast.success("거래 내역이 등록되었습니다.");
        setShowForm(false);
        setForm({ client: "", title: "", amount: "", memo: "", type: "SALE" });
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
        const res = await apiFetch(`/api/sales/delete?type=sales_order&id=${id}`, {
          method: 'DELETE'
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
