'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { PrivacyRequest } from '@/lib/privacy';
import { getRemainingDaysKST } from '@/lib/privacy/deadline';
import { toast } from 'sonner';

export default function PrivacyRequestsContent() {
  const { t } = useLanguage();
  const [requests, setRequests] = useState<PrivacyRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [type, setType] = useState('ACCESS');
  const [subjectName, setSubjectName] = useState('');
  const [subjectContact, setSubjectContact] = useState('');
  const [note, setNote] = useState('');

  const loadRequests = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/settings/privacy-requests');
      if (!res.ok) {
        toast.error(t('privacy_req_toast_load_fail'));
        return;
      }
      const data = await res.json();
      setRequests(data.requests || []);
    } catch {
      toast.error(t('privacy_req_toast_load_fail'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim() || !subjectContact.trim()) return;

    try {
      setSubmitting(true);
      const res = await fetch('/api/settings/privacy-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          subject_name: subjectName.trim(),
          subject_contact: subjectContact.trim(),
          note: note.trim() || undefined,
        }),
      });

      if (!res.ok) {
        toast.error(t('privacy_req_toast_create_fail'));
        return;
      }

      toast.success(t('privacy_req_toast_created'));
      setSubjectName('');
      setSubjectContact('');
      setNote('');
      setShowForm(false);
      loadRequests();
    } catch {
      toast.error(t('privacy_req_toast_create_fail'));
    } finally {
      setSubmitting(false);
    }
  };

  const getTypeLabel = (k: string) => {
    if (k === 'ACCESS') return t('privacy_req_type_access');
    if (k === 'CORRECTION') return t('privacy_req_type_correction');
    if (k === 'DELETION') return t('privacy_req_type_deletion');
    if (k === 'SUSPENSION') return t('privacy_req_type_suspension');
    return t('privacy_req_type_withdraw');
  };

  const getStatusLabel = (k: string) => {
    if (k === 'RECEIVED') return t('privacy_req_status_received');
    if (k === 'FORWARDED') return t('privacy_req_status_forwarded');
    if (k === 'IN_PROGRESS') return t('privacy_req_status_in_progress');
    if (k === 'DONE') return t('privacy_req_status_done');
    return t('privacy_req_status_rejected');
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-4 py-2 text-xs font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition shadow-sm"
        >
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
                const isOver = r.status !== 'DONE' && r.status !== 'REJECTED' && rem <= 1;
                return (
                  <tr key={r.id} className={isOver ? 'bg-red-50/40 dark:bg-red-950/20' : ''}>
                    <td className="px-4 py-3 text-xs text-neutral-500">{new Date(r.received_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}</td>
                    <td className="px-4 py-3 font-medium">{getTypeLabel(r.type)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-600 dark:text-neutral-400">{r.subject_ref}</td>
                    <td className="px-4 py-3 text-xs">
                      {new Date(r.due_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}
                      {r.status !== 'DONE' && r.status !== 'REJECTED' && (
                        <span className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold ${rem <= 1 ? 'bg-red-500 text-white' : 'bg-neutral-200 dark:bg-neutral-800'}`}>
                          D-{rem}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">{getStatusLabel(r.status)}</td>
                    <td className="px-4 py-3 text-xs text-neutral-500">{r.result_note || '-'}</td>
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
