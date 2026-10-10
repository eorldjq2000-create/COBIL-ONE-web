'use client';

import React, { useState } from 'react';
import { Copy, Check, Link as LinkIcon } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { canEditEdiSettings } from './ediAccess.logic';
import { useEdiItemMap } from '@/hooks/scm/useEdiItemMap';
import EdiItemMapRowDialog from './EdiItemMapRowDialog';
import type { EdiDocLine } from './ediInbox.logic';

interface EdiDraftLinesProps {
  lines: EdiDocLine[];
  partnerId: string;
  onRelink: () => Promise<any>;
}

export default function EdiDraftLines({
  lines,
  partnerId,
  onRelink,
}: EdiDraftLinesProps) {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const canEdit = canEditEdiSettings(appUser);
  const { items, saveLine, isActionLoading } = useEdiItemMap(partnerId);

  const [mapTargetSku, setMapTargetSku] = useState<string | null>(null);
  const [copiedSku, setCopiedSku] = useState<string | null>(null);

  const handleCopySku = (sku: string) => {
    navigator.clipboard?.writeText(sku);
    setCopiedSku(sku);
    setTimeout(() => setCopiedSku(null), 2000);
  };

  const getItemDisplayName = (line: EdiDocLine) => {
    if (line.item_id) {
      const found = items.find((i) => i.id === line.item_id);
      if (found?.item_name) return found.item_name;
    }
    return line.sku_code || '-';
  };

  return (
    <div className="w-full">
      <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 font-medium text-xs">
            <tr>
              <th className="py-3 px-3 text-center w-12">#</th>
              <th className="py-3 px-4">{t('거래처 품번')}</th>
              <th className="py-3 px-4">{t('우리 품목')}</th>
              <th className="py-3 px-4 text-right">{t('수량')}</th>
              <th className="py-3 px-4 text-right">{t('단가')}</th>
              <th className="py-3 px-4 text-center">{t('상태')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-700 dark:text-zinc-300">
            {lines.map((line) => {
              const isUnmapped = line.match === 'UNMAPPED';
              return (
                <tr key={line.line_no} className={isUnmapped ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''}>
                  <td className="py-3 px-3 text-center text-xs text-zinc-400">{line.line_no}</td>
                  <td className="py-3 px-4 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                    {line.partner_sku}
                  </td>
                  <td className="py-3 px-4 font-medium text-zinc-900 dark:text-zinc-100">
                    {getItemDisplayName(line)}
                  </td>
                  <td className="py-3 px-4 text-right font-medium">
                    {line.qty} <span className="text-xs text-zinc-400">{line.uom}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono">
                    {formatCurrency(line.unit_price)}
                  </td>
                  <td className="py-3 px-4 text-center">
                    {isUnmapped ? (
                      <div className="flex items-center justify-center gap-2">
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => setMapTargetSku(line.partner_sku)}
                            className="min-h-[44px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1 transition"
                          >
                            <LinkIcon className="w-3.5 h-3.5" />
                            {t('품목 연결')}
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                            <span>{t('관리자에게 대응표 등록을 요청하세요')}</span>
                            <button
                              type="button"
                              onClick={() => handleCopySku(line.partner_sku)}
                              title={t('거래처 품번 복사')}
                              className="min-h-[44px] p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-zinc-600 dark:text-zinc-300 flex items-center gap-1"
                            >
                              {copiedSku === line.partner_sku ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span className="text-[11px]">{t('거래처 품번 복사')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {t('확정')}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {mapTargetSku && (
        <EdiItemMapRowDialog
          isOpen={Boolean(mapTargetSku)}
          onClose={() => setMapTargetSku(null)}
          onSave={async (sku, input) => {
            const res = await saveLine(sku, input);
            if (res.ok) {
              setMapTargetSku(null);
              await onRelink();
            }
            return res;
          }}
          initialRow={{ partner_sku: mapTargetSku, item_id: '' }}
          items={items}
          isSaving={isActionLoading}
        />
      )}
    </div>
  );
}
