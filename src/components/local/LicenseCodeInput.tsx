'use client';

import React, { useRef } from 'react';

export interface LicenseCodeInputProps {
  id: string;
  name?: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

function cleanAlnum(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function splitSegments(value: string): [string, string, string, string] {
  if (value.includes('-')) {
    const parts = value.split('-').slice(0, 4).map((p) => cleanAlnum(p).slice(0, 4));
    return [parts[0] ?? '', parts[1] ?? '', parts[2] ?? '', parts[3] ?? ''];
  }
  const clean = cleanAlnum(value).slice(0, 16);
  return [clean.slice(0, 4), clean.slice(4, 8), clean.slice(8, 12), clean.slice(12, 16)];
}

function formatSegments(segs: [string, string, string, string]): string {
  return segs.join('-').replace(/-+$/, '');
}

export default function LicenseCodeInput({
  id,
  name,
  value,
  onChange,
  disabled = false,
  required = false,
  className = '',
}: LicenseCodeInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);
  const segments = splitSegments(value);

  const applyDistributed = (startIdx: number, raw: string) => {
    const clean = cleanAlnum(raw);
    if (!clean) {
      const next: [string, string, string, string] = [...segments];
      next[startIdx] = '';
      onChange(formatSegments(next));
      return;
    }
    const next: [string, string, string, string] = [...segments];
    let idx = startIdx;
    let payload = clean;
    if (payload.length >= 16) {
      payload = payload.slice(-16);
      idx = 0;
    }
    let focusIdx = idx;
    for (let pos = 0; pos < payload.length && idx < 4; pos += 4, idx += 1) {
      next[idx] = payload.slice(pos, pos + 4);
      focusIdx = idx;
    }
    onChange(formatSegments(next));
    refs.current[focusIdx]?.focus();
  };

  const handleChange = (idx: number, raw: string) => {
    const clean = cleanAlnum(raw);
    if (raw.includes('-') || clean.length > 4) {
      applyDistributed(idx, raw);
      return;
    }
    const next: [string, string, string, string] = [...segments];
    next[idx] = clean;
    onChange(formatSegments(next));
    if (clean.length === 4 && idx < 3) refs.current[idx + 1]?.focus();
  };

  const handlePaste = (idx: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;
    e.preventDefault();
    applyDistributed(idx, text);
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !segments[idx] && idx > 0) {
      e.preventDefault();
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0 && e.currentTarget.selectionStart === 0) {
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 3 && e.currentTarget.selectionStart === segments[idx].length) {
      refs.current[idx + 1]?.focus();
    }
  };

  return (
    <div className={`flex items-center gap-1.5 ${className}`.trim()}>
      {segments.map((seg, idx) => (
        <React.Fragment key={idx}>
          <input
            ref={(el) => { refs.current[idx] = el; }}
            id={idx === 0 ? id : `${id}-${idx + 1}`}
            name={idx === 0 ? name : undefined}
            type="text"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            required={required}
            value={seg}
            placeholder="XXXX"
            aria-label={idx === 0 ? undefined : `Segment ${idx + 1}`}
            onChange={(e) => handleChange(idx, e.target.value)}
            onPaste={(e) => handlePaste(idx, e)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2 py-2.5 text-center font-mono text-sm uppercase tracking-wider text-neutral-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
          />
          {idx < 3 && <span className="select-none font-mono text-sm font-bold text-neutral-400">-</span>}
        </React.Fragment>
      ))}
    </div>
  );
}
