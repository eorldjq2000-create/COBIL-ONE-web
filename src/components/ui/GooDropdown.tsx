"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { animate, useMotionValue, useMotionValueEvent } from "motion/react";
import { ChevronDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export type DropdownItem = {
  label: string;
  onClick?: () => void;
};

export type OptionItem = {
  label: string;
  value: string;
  icon?: any;
};

type SpringConfig = {
  type: "spring";
  stiffness?: number;
  damping?: number;
  mass?: number;
  bounce?: number;
  visualDuration?: number;
};

export type GooDropdownProps = {
  trigger?: string;
  items?: DropdownItem[];
  options?: OptionItem[];
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  width?: number;
  align?: "start" | "end";
  gap?: number;
  itemHeight?: number;
  buttonRadius?: number;
  panelRadius?: number;
  fill?: string;
  gooStrength?: number;
  spring?: SpringConfig;
  className?: string;
};

const BTN_W = 160;
const BTN_H = 36;
const PANEL_PAD = 6;
const FILL = "#18181b"; // Sleek dark zinc

const DEFAULT_SPRING: SpringConfig = {
  type: "spring",
  visualDuration: 0.25,
  bounce: 0.2,
};

export function GooDropdown({
  trigger,
  items,
  options,
  value,
  onChange,
  placeholder = "선택...",
  width = 200,
  align = "start",
  gap = 8,
  itemHeight = 36,
  buttonRadius = 10,
  panelRadius = 14,
  fill = FILL,
  gooStrength = 6,
  spring = DEFAULT_SPRING,
  className,
}: GooDropdownProps) {
    const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const filterId = useId().replace(/[:]/g, "");

  const rootRef = useRef<HTMLDivElement>(null);

  // Normalize options vs items
  const resolvedItems: DropdownItem[] = useMemo(() => {
    if (options && options.length > 0) {
      return options.map(opt => ({
        label: opt.label,
        onClick: () => {
          onChange?.(opt.value);
          setOpen(false);
        }
      }));
    }
    return items || [];
  }, [options, items, onChange]);

  const selectedLabel = useMemo(() => {
    if (options && value !== undefined) {
      const match = options.find(o => o.value === value);
      return match ? match.label : placeholder;
    }
    return trigger || placeholder;
  }, [options, value, trigger, placeholder]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative inline-block text-left text-xs ${className || ''}`}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-900 dark:text-white font-bold border border-gray-200 dark:border-neutral-700 transition shadow-sm active:scale-[0.98]"
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div 
          className="absolute z-50 mt-1 w-full min-w-[160px] bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl shadow-xl overflow-hidden p-1 space-y-0.5 animate-in fade-in zoom-in-95 duration-150"
          style={{ width: `${width}px` }}
        >
          <div className="max-h-56 overflow-y-auto no-scrollbar space-y-0.5">
            {resolvedItems.length === 0 ? (
              <div className="px-3 py-2 text-gray-400 italic text-[11px]">{t('옵션 없음')}</div>
            ) : (
              resolvedItems.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    item.onClick?.();
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-600 dark:hover:text-indigo-300 transition flex items-center justify-between"
                >
                  <span className="truncate">{item.label}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default GooDropdown;
