"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { Building2, ChevronDown, RotateCcw } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { isCompanyWide } from "@/lib/branch/branchScope";
import { useBranchList } from "@/hooks/useBranchList";
import { toggleBranch } from "./branchMultiSelect.logic";

export interface BranchMultiSelectProps {
  value: string[];
  onChange: (v: string[]) => void;
}

export default function BranchMultiSelect({ value, onChange }: BranchMultiSelectProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { branches, loading } = useBranchList();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const handleClose = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleClose();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, handleClose]);

  if (!appUser || !isCompanyWide(appUser)) {
    return null;
  }

  const label =
    value.length === 0
      ? t("branch.filter.all") || "지점: 전체"
      : (t("branch.filter.count") || "지점: {n}곳").replace("{n}", String(value.length));

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700/60 transition shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        <Building2 className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />
        <span>{label}</span>
        <ChevronDown className="w-3 h-3 text-neutral-400" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("branch.filter.all") || "지점 선택"}
          className="absolute right-0 mt-1.5 w-52 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg p-2 z-20 space-y-1"
        >
          <div className="flex items-center justify-between pb-1 border-b border-neutral-100 dark:border-neutral-700/60 px-1">
            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              {t("branch.filter.all") || "지점: 전체"}
            </span>
            {value.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline focus:outline-none"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>{t("branch.filter.reset") || "전체 보기"}</span>
              </button>
            )}
          </div>

          <div className="max-h-48 overflow-y-auto space-y-0.5 pt-0.5" role="group">
            {loading ? (
              <div className="py-2 text-center text-xs text-neutral-400">...</div>
            ) : branches.length === 0 ? (
              <div className="py-2 text-center text-xs text-neutral-400">-</div>
            ) : (
              branches.map((b) => {
                const checked = value.includes(b.uid);
                return (
                  <label
                    key={b.uid}
                    className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700/50 cursor-pointer text-xs text-neutral-800 dark:text-neutral-200"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onChange(toggleBranch(value, b.uid, e.target.checked))}
                      className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5"
                    />
                    <span className="truncate">{b.name}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
