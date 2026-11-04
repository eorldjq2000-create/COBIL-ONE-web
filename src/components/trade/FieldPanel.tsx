import React, { useState } from 'react';
import {
  DocView, FIELD_ORDER, CORE_FIELDS, NAME_FIELDS, fieldLabel, fieldStateLabel,
  orderedFields, bulkOkCount, valueToInput, inputToValue, candidateChoices, validateOverrideReason,
} from './tradeDocDetail.logic';

export interface FieldPanelProps {
  t: (k: string) => string; doc: DocView; canEdit: boolean; busy: boolean;
  onEdit: (name: string, value: string | string[] | null) => void;
  onConfirm: (name: string) => void; onOverride: (name: string, reason: string) => void; onBulk: () => void;
  focusedField: string | null; onFocusField: (name: string) => void;
}

export default function FieldPanel(props: FieldPanelProps) {
  const { t, doc, canEdit, busy, onEdit, onConfirm, onOverride, onBulk, focusedField, onFocusField } = props;
  const fields = orderedFields(doc);
  const specs = FIELD_ORDER[doc.doc_type as 'BL' | 'INVOICE' | 'PACKING'] || [];
  const specMap = new Map(specs.map((s) => [s.name, s]));
  const core = (CORE_FIELDS[doc.doc_type as 'BL' | 'INVOICE' | 'PACKING'] || []) as readonly string[];
  const names = (NAME_FIELDS[doc.doc_type as 'BL' | 'INVOICE' | 'PACKING'] || []) as readonly string[];

  const [inputMap, setInputMap] = useState<Record<string, string>>({});
  const [errorMap, setErrorMap] = useState<Record<string, string | null>>({});
  const [overrideField, setOverrideField] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const bulkCount = bulkOkCount(doc);

  const handleSave = (name: string) => {
    const spec = specMap.get(name);
    if (!spec || spec.kind === 'lines') return;
    const raw = inputMap[name] ?? valueToInput(spec.kind, doc.fields[name]?.value);
    const parsed = inputToValue(spec.kind, raw);
    if (!parsed.ok) {
      setErrorMap((prev) => ({ ...prev, [name]: t('값 형식이 올바르지 않습니다') }));
      return;
    }
    onEdit(name, parsed.value);
  };

  const renderField = (name: string) => {
    const field = doc.fields[name] ?? null;
    const spec = specMap.get(name);
    const kind = spec?.kind ?? 'string';
    const currentVal = inputMap[name] !== undefined ? inputMap[name] : valueToInput(kind, field?.value);
    const isChanged = inputMap[name] !== undefined && inputMap[name] !== valueToInput(kind, field?.value);
    const choices = field ? candidateChoices(field) : [];
    const isUnreviewed = field && field.reviewed_at === null;

    return (
      <div
        key={name}
        onClick={() => onFocusField(name)}
        className={`p-3 rounded-lg border mb-3 transition-colors ${focusedField === name ? 'border-primary-500 bg-primary-50/20' : 'border-neutral-200 bg-white dark:bg-neutral-950'}`}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <label htmlFor={`field-${name}`} className="font-medium text-sm text-neutral-800">
            {fieldLabel(name, t)} {spec?.required && <span className="text-red-500">*</span>}
          </label>
          <span className="text-xs px-2 py-0.5 rounded font-medium bg-neutral-100 text-neutral-600">
            {fieldStateLabel(field, t)}
          </span>
        </div>

        {kind === 'lines' ? (
          <div className="overflow-x-auto text-xs my-2 border rounded">
            <table className="min-w-full divide-y divide-neutral-200">
              <tbody className="divide-y divide-neutral-100">
                {Array.isArray(field?.value) && field.value.map((row: any, i: number) => (
                  <tr key={i} className="hover:bg-neutral-50">
                    {Object.entries(row).map(([k, v]) => <td key={k} className="px-2 py-1">{String(v ?? '—')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : kind === 'string[]' ? (
          <textarea
            id={`field-${name}`} rows={2} disabled={!canEdit || busy} value={currentVal}
            onChange={(e) => { setInputMap((p) => ({ ...p, [name]: e.target.value })); setErrorMap((p) => ({ ...p, [name]: null })); }}
            className="w-full text-sm p-2 border rounded border-neutral-300 disabled:bg-neutral-100 min-h-[44px]"
          />
        ) : (
          <input
            id={`field-${name}`} type="text" disabled={!canEdit || busy} value={currentVal}
            onChange={(e) => { setInputMap((p) => ({ ...p, [name]: e.target.value })); setErrorMap((p) => ({ ...p, [name]: null })); }}
            className="w-full text-sm p-2 border rounded border-neutral-300 disabled:bg-neutral-100 min-h-[44px]"
          />
        )}
        {errorMap[name] && <div className="text-xs text-red-500 mt-1">{errorMap[name]}</div>}

        <div className="text-xs text-neutral-500 mt-1">
          {field?.evidence_text
            ? t('근거: "{text}" ({page}쪽)').replace('{text}', field.evidence_text).replace('{page}', String(field.page ?? 1))
            : t('근거 없음')}
        </div>

        {choices.length > 0 && canEdit && (
          <div className="flex flex-wrap gap-1 mt-2">
            {choices.map((c) => (
              <button
                key={c} type="button" disabled={busy}
                onClick={(e) => { e.stopPropagation(); setInputMap((p) => ({ ...p, [name]: c })); setErrorMap((p) => ({ ...p, [name]: null })); }}
                className="text-xs px-2 py-1 border rounded bg-neutral-50 hover:bg-neutral-100 min-h-[44px]"
              >
                {c}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 mt-2">
          {canEdit && isChanged && (
            <button
              type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); handleSave(name); }}
              className="text-xs px-3 py-1 bg-primary-600 text-white rounded font-medium min-h-[44px]"
            >
              {t('저장')}
            </button>
          )}
          {canEdit && isUnreviewed && (
            <button
              type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); onConfirm(name); }}
              className="text-xs px-3 py-1 bg-emerald-600 text-white rounded font-medium min-h-[44px]"
            >
              {t('맞음')}
            </button>
          )}
          {canEdit && field?.status === 'FAILED_CHECK' && (
            <button
              type="button" disabled={busy}
              onClick={(e) => { e.stopPropagation(); setOverrideField(name); setOverrideReason(''); }}
              className="text-xs px-3 py-1 border border-amber-500 text-amber-700 rounded font-medium min-h-[44px]"
            >
              {t('검증 무시')}
            </button>
          )}
        </div>

        {overrideField === name && (
          <div className="mt-2 p-2 bg-amber-50 rounded border border-amber-200">
            <input
              type="text" placeholder={t('무시 사유 입력 (1~200자)')} value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)} className="w-full text-xs p-1.5 border rounded mb-1 min-h-[44px]"
            />
            <div className="flex gap-2">
              <button
                type="button" disabled={busy || !validateOverrideReason(overrideReason).ok}
                onClick={(e) => { e.stopPropagation(); onOverride(name, overrideReason); setOverrideField(null); }}
                className="text-xs px-2 py-1 bg-amber-600 text-white rounded disabled:opacity-50 min-h-[44px]"
              >
                {t('적용')}
              </button>
              <button
                type="button" onClick={(e) => { e.stopPropagation(); setOverrideField(null); }}
                className="text-xs px-2 py-1 border rounded min-h-[44px]"
              >
                {t('취소')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const attentionFields = fields.filter((f) => f.group === 'ATTENTION' || core.includes(f.name) || names.includes(f.name));
  const normalFields = fields.filter((f) => f.group === 'OK' && !core.includes(f.name) && !names.includes(f.name));

  return (
    <div className="space-y-2">
      {attentionFields.map((f) => renderField(f.name))}
      {normalFields.length > 0 && (
        <details className="mt-4 border rounded-lg p-2 bg-neutral-50/50">
          <summary className="cursor-pointer text-xs font-semibold text-neutral-700 p-2 min-h-[44px] flex items-center">
            {t('정상 칸 목록')} ({normalFields.length})
          </summary>
          <div className="mt-2">{normalFields.map((f) => renderField(f.name))}</div>
        </details>
      )}
      {canEdit && bulkCount > 0 && (
        <div className="pt-2">
          <button
            type="button" disabled={busy} onClick={onBulk}
            className="w-full py-2 px-4 rounded-lg bg-neutral-800 text-white text-xs font-semibold hover:bg-neutral-900 disabled:opacity-50 min-h-[44px]"
          >
            {t('정상 칸 {n}개 모두 맞음').replace('{n}', String(bulkCount))}
          </button>
        </div>
      )}
    </div>
  );
}
