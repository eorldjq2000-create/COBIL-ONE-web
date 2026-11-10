'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import type { PrivacyRequest } from '@/lib/privacy';
import { getRemainingDaysKST } from '@/lib/privacy/deadline';
import { toast } from 'sonner';

async function computeHash(val: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(val));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '0'.repeat(64);
}

export default function PrivacyRequestsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || undefined;

  const [requests, setRequests] = useState<PrivacyRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [type, setType] = useState('ACCESS');
  const [subjectName, setSubjectName] = useState('');
  const [subjectContact, setSubjectContact] = useState('');
  const [note, setNote] = useState('');

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const data = await v2Fetch<{ privacy_requests: PrivacyRequest[] }>('/api/v2/operations/privacy-requests', { companyId });
      setRequests(data.privacy_requests || []);
    } catch {
      toast.error(t('privacy_req_toast_load_fail'));
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => { loadRequests(); }, [loadRequests]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim() || !subjectContact.trim()) return;

    try {
      setSubmitting(true);
      const contactVal = subjectContact.trim();
      const payload: Record<string, unknown> = {
        request_type: type === 'WITHDRAW_CONSENT' ? 'SUSPENSION' : type,
        memo: [subjectName.trim() ? `[${subjectName.trim()}]` : '', note.trim()].filter(Boolean).join(' ') || undefined,
      };

      if (contactVal.includes('@')) {
        payload.subject_email = contactVal.toLowerCase();
      } else {
        payload.subject_email_hash = await computeHash(contactVal.replace(/[-\s]/g, '').toLowerCase());
      }

      await v2Fetch('/api/v2/operations/privacy-requests', {
        method: 'POST',
        companyId,
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      });

      toast.success(t('privacy_req_toast_created'));
      setSubjectName('');
      setSubjectContact('');
      setNote('');
      setShowForm(false);
      setIdempotencyKey(crypto.randomUUID());
      await loadRequests();
    } catch {
      toast.error(t('privacy_req_toast_create_fail'));
    } finally {
      setSubmitting(false);
    }
  };

  const getTypeLabel = (k: string) =>
    k === 'ACCESS' ? t('privacy_req_type_access') :
    k === 'CORRECTION' ? t('privacy_req_type_correction') :
    k === 'DELETION' ? t('privacy_req_type_deletion') :
    k === 'SUSPENSION' ? t('privacy_req_type_suspension') : t('privacy_req_type_withdraw');

  const getStatusLabel = (k: string) =>
    k === 'RECEIVED' ? t('privacy_req_status_received') :
    k === 'FORWARDED' ? t('privacy_req_status_forwarded') :
    k === 'IN_PROGRESS' ? t('privacy_req_status_in_progress') :
    k === 'DONE' || k === 'COMPLETED' ? t('privacy_req_status_done') : t('privacy_req_status_rejected');

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button onClick={() => setShowForm(!showForm)} className="px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition shadow-sm">
          {t('privacy_req_new_btn')}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="p-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-4 shadow-sm">
          <h2 className="text-base font-bold text-neutral-900 dark:text-white">{t('privacy_req_new_form_title')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('privacy_req_type_label')}</label>
              <select value={type} onChange={(e) => setType(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent">
                <option value="ACCESS">{t('privacy_req_type_access')}</option>
                <option value="CORRECTION">{t('privacy_req_type_correction')}</option>
                <option value="DELETION">{t('privacy_req_type_deletion')}</option>
                <option value="SUSPENSION">{t('privacy_req_type_suspension')}</option>
                <option value="WITHDRAW_CONSENT">{t('privacy_req_type_withdraw')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('privacy_req_name_label')}</label>
              <input type="text" required placeholder={t('privacy_req_name_ph')} value={subjectName} onChange={(e) => setSubjectName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('privacy_req_contact_label')}</label>
            <input type="text" required placeholder={t('privacy_req_contact_ph')} value={subjectContact} onChange={(e) => setSubjectContact(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-neutral-600 dark:text-neutral-400">{t('privacy_req_note_label')}</label>
            <textarea rows={2} placeholder={t('privacy_req_note_ph')} value={note} onChange={(e) => setNote(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">{t('privacy_req_cancel')}</button>
            <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">{submitting ? t('privacy_req_submitting') : t('privacy_req_submit')}</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="p-12 text-center text-sm text-neutral-500">{t('privacy_req_loading')}</div>
      ) : requests.length === 0 ? (
        <div className="p-12 text-center text-sm text-neutral-500 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">{t('privacy_req_empty')}</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-xs font-semibold uppercase text-neutral-500">
              <tr>
                <th className="px-4 py-3">{t('privacy_req_col_received')}</th>
                <th className="px-4 py-3">{t('privacy_req_col_type')}</th>
                <th className="px-4 py-3">{t('privacy_req_col_subject')}</th>
                <th className="px-4 py-3">{t('privacy_req_col_due')}</th>
                <th className="px-4 py-3">{t('privacy_req_col_status')}</th>
                <th className="px-4 py-3">{t('privacy_req_col_result')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {requests.map((r) => {
                const rem = getRemainingDaysKST(r.due_at);
                const isOver = r.status !== 'DONE' && r.status !== 'COMPLETED' && r.status !== 'REJECTED' && rem <= 1;
                const ref = r.request_no || r.subject_ref || r.id;
                const reqType = r.request_type || r.type;
                return (
                  <tr key={r.id} className={isOver ? 'bg-red-50/40 dark:bg-red-950/20' : ''}>
                    <td className="px-4 py-3 text-xs text-neutral-500">
                      {r.received_at ? new Date(r.received_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '-'}
                    </td>
                    <td className="px-4 py-3 font-medium">{getTypeLabel(reqType)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-600 dark:text-neutral-400">{ref}</td>
                    <td className="px-4 py-3 text-xs">
                      {r.due_at ? new Date(r.due_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '-'}
                      {r.status !== 'DONE' && r.status !== 'COMPLETED' && r.status !== 'REJECTED' && (
                        <span className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold ${rem <= 1 ? 'bg-red-500 text-white' : 'bg-neutral-200 dark:bg-neutral-800'}`}>
                          D-{rem}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">{getStatusLabel(r.status)}</td>
                    <td className="px-4 py-3 text-xs text-neutral-500">{r.memo || r.result_note || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
