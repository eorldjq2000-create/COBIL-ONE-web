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

      setIsSubmittingCollection(true);
      try {
        // API를 통한 백엔드 트랜잭션 처리 (보안 룰 API-First 원칙 준수)
        const res = await apiFetch('/api/trade/collections', {
          method: 'POST',
          body: JSON.stringify({
            payload: {
              client: colForm.client,
              client_id: colForm.client_id || undefined,
              amount: Number(colForm.amount),
              date: colForm.date,
              method: colForm.method,
              memo: colForm.memo,
              ...(fxPayload ?? {}),
            }
          })
        });
  
        if (!res.ok) {
          const resData = await res.json().catch(() => ({}));
          if (res.status === 403) {
            toast.error(resData.error || '접근 권한이 없습니다.');
            return;
          }
          throw new Error(resData.error || '수금 처리 중 오류가 발생했습니다.');
        }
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
        // onSnapshot이 자동 처리하므로 await loadCollections() 제거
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
        const res = await apiFetch(`/api/sales/delete?type=collection&id=${id}`, {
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
