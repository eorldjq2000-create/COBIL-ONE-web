import { useState, useEffect } from 'react';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { toast } from 'sonner';

export function useCompanyTokenActions() {
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) {
      setIsSuperAdmin(false);
      return;
    }
    const unsub = onSnapshot(doc(db, 'Admins', user.uid), (snap) => {
      setIsSuperAdmin(snap.exists() && snap.data()?.superAdmin === true);
    });
    return () => unsub();
  }, []);

  const handleGrantAiTokens = async (company: any) => {
    const input = window.prompt(`[${company.company_name}] 기업에 추가 지급할 AI 토큰 수량을 입력하세요:`, '10000');
    if (!input) return;
    const amount = Number(input);
    if (isNaN(amount) || !Number.isInteger(amount) || amount < 1 || amount > 1000000) {
      toast.error('올바른 수량을 입력해 주세요 (1 이상 1,000,000 이하의 정수).');
      return;
    }

    const reasonInput = window.prompt('지급 사유를 입력하세요 (1~200자):', '관리자 수동 지급');
    if (!reasonInput || reasonInput.trim().length === 0 || reasonInput.trim().length > 200) {
      toast.error('사유는 1~200자로 입력해야 합니다.');
      return;
    }
    const reason = reasonInput.trim();

    let kind: 'BONUS' | 'CONTRACT' = 'BONUS';
    let paidWon: number | null = null;
    let expiresOn: string | null = null;

    if (company.token_contract_mode === 'INVOICED') {
      const isContract = window.confirm(
        `[기업계약 모드]\n계약 지급(세금계산서)으로 처리하시겠습니까?\n'확인': 계약 지급, '취소': 일반 보너스 지급`
      );
      if (isContract) {
        kind = 'CONTRACT';
        const paidInput = window.prompt('계약 금액(원, 정수)을 입력하세요 (선택):', '0');
        if (paidInput !== null && paidInput.trim() !== '') {
          const p = Number(paidInput);
          if (!isNaN(p) && Number.isInteger(p) && p >= 0) paidWon = p;
        }
        const expInput = window.prompt('만료일(YYYY-MM-DD)을 입력하세요 (무기한은 빈칸):', '');
        if (expInput && /^\d{4}-\d{2}-\d{2}$/.test(expInput.trim())) {
          expiresOn = expInput.trim();
        }
      }
    }

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/companies/${company.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'GRANT_TOKENS',
          amount,
          idempotency_key: crypto.randomUUID(),
          reason,
          kind,
          ...(paidWon !== null ? { paid_won: paidWon } : {}),
          ...(expiresOn ? { expires_on: expiresOn } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'AI 토큰 지급 실패');

      if (data.duplicate) {
        toast.info(`[${company.company_name}] 이미 처리된 지급 요청입니다.`);
      } else {
        toast.success(`[${company.company_name}] 기업에 AI 토큰 ${amount.toLocaleString()}개가 지급되었습니다.`);
      }
    } catch (error: any) {
      console.error('Grant AI tokens failed', error);
      toast.error(error.message || 'AI 토큰 지급에 실패했습니다.');
    }
  };

  const handleSetTokenContractMode = async (company: any, nextMode: 'STANDARD' | 'INVOICED', note?: string) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/companies/${company.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'SET_TOKEN_CONTRACT_MODE',
          mode: nextMode,
          note: note || '',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '계약 모드 변경 실패');

      toast.success(
        `토큰 계약 모드가 [${nextMode === 'INVOICED' ? '기업계약(세금계산서)' : '일반(STANDARD)'}](으)로 변경되었습니다.`
      );
      return data;
    } catch (error: any) {
      console.error('Set token contract mode failed', error);
      toast.error(error.message || '계약 모드 변경에 실패했습니다.');
      throw error;
    }
  };

  return {
    isSuperAdmin,
    handleGrantAiTokens,
    handleSetTokenContractMode,
  };
}
