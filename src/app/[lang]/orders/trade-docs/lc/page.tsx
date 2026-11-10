'use client';

import React, { useState, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { deriveAccess } from '@/components/trade/tradeDocList.logic';
import { useLcRegistry } from '@/components/trade/useLcRegistry';
import { deletedText, lcErrorText } from '@/components/trade/lcRequests';
import type { LcRow } from '@/components/trade/lcForm.logic';
import LcList from '@/components/trade/LcList';
import LcForm from '@/components/trade/LcForm';
import TradeV2Provider from '@/components/trade/TradeV2Provider';

function LcContent() {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const { appUser } = useAuth();
  const [keyword, setKeyword] = useState('');
  const [form, setForm] = useState<{ editing: LcRow | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const role = appUser?.role;
  const canWriteSales = hasPermission(appUser, 'canWriteSales');
  const canManageWarehouse = hasPermission(appUser, 'canManageWarehouse');
  const canViewSales = hasPermission(appUser, 'canViewSales');

  const access = useMemo(() => deriveAccess({
    role,
    canWriteSales,
    canManageWarehouse,
    canViewSales,
  }), [role, canWriteSales, canManageWarehouse, canViewSales]);

  const lc = useLcRegistry({ access });

  const openNew = useCallback(() => {
    lc.resetIdem();
    setNotice(null);
    setForm({ editing: null });
  }, [lc]);

  const openEdit = useCallback((row: LcRow) => {
    setNotice(null);
    setForm({ editing: row });
  }, []);

  const closeForm = useCallback((saved: boolean) => {
    if (saved) setNotice(tRef.current('저장했습니다'));
    setForm(null);
  }, []);

  const handleDelete = useCallback(async (row: LcRow) => {
    if (!window.confirm(`${row.lc_number} — ${tRef.current('이 신용장을 지울까요?')}`)) return;
    const res = await lc.remove(row);
    setNotice(res.ok ? deletedText(res.result, tRef.current) : lcErrorText(res.error, tRef.current));
  }, [lc]);

  return (
    <div className="container mx-auto px-4 py-6 max-w-7xl">
      <LcList
        t={t}
        canEdit={access.sw}
        status={lc.status}
        errorCode={lc.errorCode}
        rows={lc.rows}
        keyword={keyword}
        notice={notice}
        busy={lc.busy}
        docsHref="/orders/trade-docs"
        onKeyword={setKeyword}
        onReload={lc.reload}
        onNew={openNew}
        onEdit={openEdit}
        onDelete={handleDelete}
      />
      {form && access.sw && lc.status === 'ready' && (
        <LcForm t={t} editing={form.editing} busy={lc.busy} onSave={lc.save} onClose={closeForm} />
      )}
    </div>
  );
}

export default function TradeLcPage() {
  return (
    <SubscriptionGuard feature="trade">
      <TradeV2Provider>
        <LcContent />
      </TradeV2Provider>
    </SubscriptionGuard>
  );
}
