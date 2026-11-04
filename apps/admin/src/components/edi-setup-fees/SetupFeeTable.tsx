'use client';

import React, { useState } from 'react';
import { SetupFeeRow, FeeState } from '@/lib/ediSetupFeePolicy';
import {
  FEE_LABEL,
  PARTNER_STATUS_LABEL,
  actionsForRow,
  formatChangedAt,
  validateReasonText,
} from './setupFeeRows.logic';

export interface SetupFeeTableProps {
  rows: SetupFeeRow[];
  isSuperAdmin: boolean;
  busyKey: string | null;
  onAction: (row: SetupFeeRow, targetState: FeeState, opts?: { note?: string; reason?: string }) => void;
}

export function SetupFeeTable({ rows, isSuperAdmin, busyKey, onAction }: SetupFeeTableProps) {
  const [rollbackKey, setRollbackKey] = useState<string | null>(null);
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});
  const [noteOpenKey, setNoteOpenKey] = useState<string | null>(null);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  if (rows.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-neutral-500 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800">
        처리할 구축비가 없습니다
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <table className="w-full text-left text-sm text-neutral-700 dark:text-neutral-300">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-xs text-neutral-500 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="py-3 px-4">회사</th>
              <th className="py-3 px-4">거래처</th>
              <th className="py-3 px-4">EDI 상태</th>
              <th className="py-3 px-4">구축비</th>
              <th className="py-3 px-4">변경일</th>
              <th className="py-3 px-4 text-right">작업</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {rows.map((row) => {
              const key = `${row.company_code}/${row.partner_id}`;
              const isBusy = busyKey === key;
              const actions = actionsForRow(row);
              const reason = reasonMap[key] || '';
              const note = noteMap[key] || '';
              const isRollbackOpen = rollbackKey === key;
              const isNoteOpen = noteOpenKey === key;

              return (
                <React.Fragment key={key}>
                  <tr className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                    <td className="py-3 px-4 font-medium">{row.company_name || row.company_code}</td>
                    <td className="py-3 px-4">{row.client_name || '—'}</td>
                    <td className="py-3 px-4">{PARTNER_STATUS_LABEL[row.status] || row.status}</td>
                    <td className="py-3 px-4 font-semibold">{FEE_LABEL[row.setup_fee.state] || row.setup_fee.state}</td>
                    <td className="py-3 px-4 text-xs text-neutral-500">{formatChangedAt(row.setup_fee.changed_at)}</td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {actions.next && (
                        <>
                          <button type="button" disabled={!isSuperAdmin || isBusy} onClick={() => onAction(row, actions.next!.state, isNoteOpen && note ? { note } : undefined)} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded text-xs">
                            {actions.next.label}
                          </button>
                          <button type="button" disabled={!isSuperAdmin || isBusy} onClick={() => setNoteOpenKey(isNoteOpen ? null : key)} className="px-2 py-1 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-300 rounded text-xs">
                            메모
                          </button>
                        </>
                      )}
                      {actions.rollback && (
                        <div className="inline-block">
                          <button type="button" disabled={!isSuperAdmin || isBusy || !actions.rollback.enabled} onClick={() => setRollbackKey(isRollbackOpen ? null : key)} className="px-2.5 py-1 bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 disabled:opacity-50 text-neutral-800 dark:text-neutral-200 rounded text-xs">
                            {actions.rollback.label}
                          </button>
                          {!actions.rollback.enabled && actions.rollback.reason && (
                            <span className="ml-2 text-xs text-red-500">{actions.rollback.reason}</span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                  {isRollbackOpen && (
                    <tr className="bg-amber-50/40 dark:bg-amber-950/20">
                      <td colSpan={6} className="p-3">
                        <div className="flex flex-col sm:flex-row gap-2 items-center">
                          <textarea value={reason} onChange={(e) => setReasonMap((prev) => ({ ...prev, [key]: e.target.value }))} placeholder="되돌리기 사유 (1~200자)" className="flex-1 w-full text-xs p-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" rows={1} />
                          <div className="flex gap-2 shrink-0">
                            <button type="button" disabled={!isSuperAdmin || isBusy || !validateReasonText(reason).valid} onClick={() => { onAction(row, actions.rollback!.state, { reason }); setRollbackKey(null); }} className="px-3 py-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded text-xs">
                              확인
                            </button>
                            <button type="button" onClick={() => setRollbackKey(null)} className="px-2.5 py-1 bg-neutral-200 dark:bg-neutral-700 rounded text-xs">
                              취소
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                  {isNoteOpen && (
                    <tr className="bg-neutral-50 dark:bg-neutral-800/40">
                      <td colSpan={6} className="p-2">
                        <input type="text" value={note} onChange={(e) => setNoteMap((prev) => ({ ...prev, [key]: e.target.value }))} placeholder="메모 (최대 200자, 고객사 화면에도 표시될 수 있음)" className="w-full text-xs p-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900" />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List */}
      <div className="md:hidden space-y-3">
        {rows.map((row) => {
          const key = `${row.company_code}/${row.partner_id}`;
          const isBusy = busyKey === key;
          const actions = actionsForRow(row);
          return (
            <div key={key} className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-semibold text-sm">{row.company_name || row.company_code}</div>
                  <div className="text-xs text-neutral-500">{row.client_name}</div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 rounded">{FEE_LABEL[row.setup_fee.state]}</span>
                  <div className="text-[10px] text-neutral-400 mt-1">{formatChangedAt(row.setup_fee.changed_at)}</div>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                {actions.next && (
                  <button type="button" disabled={!isSuperAdmin || isBusy} onClick={() => onAction(row, actions.next!.state)} className="px-3 py-1 bg-blue-600 text-white rounded text-xs disabled:opacity-50">
                    {actions.next.label}
                  </button>
                )}
                {actions.rollback && (
                  <button type="button" disabled={!isSuperAdmin || isBusy || !actions.rollback.enabled} onClick={() => setRollbackKey(rollbackKey === key ? null : key)} className="px-2.5 py-1 bg-neutral-200 dark:bg-neutral-700 rounded text-xs disabled:opacity-50">
                    {actions.rollback.label}
                  </button>
                )}
              </div>
              {!actions.rollback?.enabled && actions.rollback?.reason && (
                <div className="text-xs text-red-500 text-right">{actions.rollback.reason}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
