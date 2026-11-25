"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface DepartmentSelectProps {
  value?: string;
  onChange: (deptId: string) => void;
  className?: string;
  labelClassName?: string;
  selectClassName?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
}

export function DepartmentSelect({
  value,
  onChange,
  className,
  labelClassName,
  selectClassName,
  id = "department-select",
  disabled = false,
  required = false,
}: DepartmentSelectProps) {
  const { t } = useLanguage();
  const [departments, setDepartments] = useState<Array<{ id: string; name: string; branch: string | null }>>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    v2AuthFetch('/api/v2/r/departments')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const depts: Array<{ id: string; name: string; branch: string | null }> =
          Array.isArray(data.me?.departments)
            ? data.me.departments
            : Array.isArray(data.rows)
              ? data.rows.map((r: { id: string; name?: string; code?: string; branch?: string | null }) => ({
                  id: r.id,
                  name: r.name || r.code || r.id,
                  branch: r.branch ?? null,
                }))
              : [];
        setDepartments(depts);
        setLoaded(true);

        if (depts.length === 1 && value !== depts[0].id) {
          onChange(depts[0].id);
        } else if (depts.length >= 2 && !value && data.me?.suggested_id) {
          onChange(data.me.suggested_id);
        }
      })
      .catch(() => {
        if (active) setLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  if (!loaded || departments.length <= 1) {
    return null;
  }

  return (
    <div className={className}>
      <label htmlFor={id} className={labelClassName || "text-xs text-gray-400 font-bold block mb-1"}>
        {t('부서 *')}
      </label>
      <select
        id={id}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
        className={selectClassName || "w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"}
      >
        <option value="" className="text-gray-500">
          {t('부서 선택')}
        </option>
        {departments.map((dept) => (
          <option key={dept.id} value={dept.id} className="text-gray-800 dark:text-neutral-200">
            {dept.branch ? `${dept.branch} · ${dept.name}` : dept.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export default DepartmentSelect;
