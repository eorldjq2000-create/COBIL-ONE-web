import { useState } from 'react';
import { toast } from 'sonner';
import { AppUser } from '@/contexts/AuthContext';
import { OrderFormType } from './types';

interface UseProductionOrderActionsProps {
  appUser: AppUser | null;
  boms: any[];
  warehouses: any[];
  apiFetch: any;
  loadAll: () => Promise<void>;
  orderForm: OrderFormType;
  setOrderForm: React.Dispatch<React.SetStateAction<OrderFormType>>;
  setShowOrderForm: (show: boolean) => void;
  setShowOrderMoveModal: (modal: { id: string; current_warehouse: string } | null) => void;
  orderIdempotencyKey: string;
}

export function useProductionOrderActions({
  appUser, boms, warehouses, apiFetch, loadAll,
  orderForm, setOrderForm, setShowOrderForm, setShowOrderMoveModal, orderIdempotencyKey
}: UseProductionOrderActionsProps) {
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);

  const handleOrderCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderForm.bom_id || !orderForm.qty || !orderForm.planned_date || !orderForm.warehouse_id) {
      toast.error('필수 항목(제품, 수량, 창고, 일자)을 모두 입력해주세요.');
      return;
    }
    const bom = boms.find(b => b.id === orderForm.bom_id);
    const requiredMaterials = bom?.materials?.map((m: { name: string; qty: number | string; sku_code?: string }) => ({
      raw_material_id: m.sku_code || null,
      raw_material_name: m.name,
      required_quantity: Number(m.qty),
      sku_code: m.sku_code || null,
    }));
    try {
      const response = await apiFetch('/api/trade/production-orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotency_key: orderIdempotencyKey || crypto.randomUUID(),
          product_id: orderForm.bom_id, product_name: bom?.product_name || "Unknown",
          branch_id: orderForm.warehouse_id, warehouse_id: orderForm.warehouse_id,
          user_branch: appUser?.branch || 'HQ', quantity: Number(orderForm.qty),
          due_date: orderForm.planned_date, bom_items: requiredMaterials || []
        })
      });
      if (!response.ok) {
        if (response.status === 409) { toast.error("이미 처리중인 요청입니다. (중복 방지)"); return; }
        throw new Error('API Request Failed');
      }
      toast.success('생산지시가 성공적으로 등록되었습니다.');
      setShowOrderForm(false);
      setOrderForm({ bom_id: '', bom_name: '', qty: '', planned_date: '', warehouse_id: '', memo: '' });
      await loadAll();
    } catch (e) {
      console.error(e);
      toast.error('생산지시 등록 중 오류가 발생했습니다.');
    }
  };

  const handleOrderMove = async (orderId: string, targetWarehouseId: string) => {
    if (!targetWarehouseId) return;
    try {
      const whName = warehouses.find(w => w.id === targetWarehouseId)?.name || '';
      const res = await apiFetch('/api/production/orders', {
        method: 'PATCH',
        body: JSON.stringify({ orderId, action: 'move', targetWarehouseId, targetWarehouseName: whName })
      });
      if (!res.ok) { const err = await res.json(); throw new Error(err.error || '창고 변경 실패'); }
      toast.success('생산지시의 작업 창고가 변경되었습니다.');
      setShowOrderMoveModal(null);
      await loadAll();
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || '창고 변경 실패');
    }
  };

  const handleProductionComplete = async (orderId: string, goodQty?: number, defectQty?: number) => {
    const cc = appUser?.company_code;
    if (!cc) { toast.error('회사 코드를 찾을 수 없습니다.'); return; }
    setProcessingOrderId(orderId);
    toast.loading('서버에서 재고 검증 및 생산 처리 중...', { id: 'production_process' });
    try {
      const response = await apiFetch('/api/production/complete', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          orderId, company_code: cc,
          ...(goodQty !== undefined ? { good_qty: goodQty } : {}),
          ...(defectQty !== undefined ? { defect_qty: defectQty } : {}),
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '생산 처리 중 서버 오류가 발생했습니다.');
      toast.success('생산이 안전하게 완료되었습니다! 자재 차감 및 완제품 입고 완료.', { id: 'production_process' });
      await loadAll();
    } catch (error: any) {
      console.error('생산 트랜잭션 오류:', error);
      toast.error(error.message || '생산 처리 중 오류가 발생했습니다.', { id: 'production_process' });
    } finally {
      setProcessingOrderId(null);
    }
  };

  const handleMaterialReturn = async (orderId: string, items: { name: string; qty: number }[]) => {
    setProcessingOrderId(orderId);
    toast.loading('자재 반납 처리 중...', { id: 'material_return' });
    try {
      const response = await apiFetch('/api/production/return', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ orderId, items })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '자재 반납 처리 실패');
      toast.success('자재가 성공적으로 반납되었습니다.', { id: 'material_return' });
      await loadAll();
    } catch (error: any) {
      console.error('자재 반납 오류:', error);
      toast.error(error.message || '자재 반납 처리 중 오류가 발생했습니다.', { id: 'material_return' });
    } finally {
      setProcessingOrderId(null);
    }
  };

  const handleStatusChange = async (order: any, currentStatus: string) => {
    if (currentStatus === 'IN_PROGRESS') {
      const p = Number(order.planned_qty ?? order.target_qty ?? order.quantity ?? 0);
      await handleProductionComplete(order.id, p, 0);
      return;
    }
    if (currentStatus !== 'PLANNED') return;
    setProcessingOrderId(order.id);
    try {
      const res = await apiFetch('/api/production/orders', {
        method: 'PATCH', body: JSON.stringify({ orderId: order.id, action: 'start' })
      });
      if (!res.ok) { const err = await res.json(); throw new Error(err.error || '상태 변경 실패'); }
      toast.success('생산이 시작되었습니다.');
      await loadAll();
    } catch (err: any) {
      toast.error(err.message || '상태 변경 실패');
    } finally {
      setProcessingOrderId(null);
    }
  };

  return {
    processingOrderId, handleOrderCreate, handleOrderMove,
    handleStatusChange, handleProductionComplete, handleMaterialReturn
  };
}
