"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";

interface Props {
  spec: QmsSpec;
  samples: Array<Record<string, unknown>>;
  updateCell: (rowIndex: number, itemNo: number, value: unknown) => void;
}

export function QmsInspectionEntryTable({ spec, samples, updateCell }: Props) {
  const { t } = useLanguage();
  return (
    <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-700 rounded-xl">
      <table className="w-full text-center">
        <thead className="bg-neutral-50 dark:bg-neutral-900/60 font-semibold text-neutral-600 dark:text-neutral-300">
          <tr>
            <th className="px-3 py-2 border-r border-neutral-200 dark:border-neutral-700 w-12">#</th>
            {spec.items.map((it) => (
              <th key={it.item_no} className="px-3 py-2 border-r border-neutral-200 dark:border-neutral-700">
                <div>{it.name}{it.critical && <span className="text-rose-500 ml-0.5">*</span>}</div>
                <div className="text-[10px] text-neutral-400 font-normal">
                  {it.type === "NUMERIC" ? `${it.lower ?? ""} ~ ${it.upper ?? ""} ${it.unit || ""}` : t("합/부")}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
          {samples.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/40">
              <td className="px-2 py-1.5 font-mono text-neutral-400 border-r border-neutral-200 dark:border-neutral-700">{rIdx + 1}</td>
              {spec.items.map((it) => {
                const val = row[String(it.item_no)];
                return (
                  <td key={it.item_no} className="px-2 py-1 border-r border-neutral-200 dark:border-neutral-700">
                    {it.type === "NUMERIC" ? (
                      <input
                        type="number"
                        step="any"
                        value={val === undefined || val === null ? "" : String(val)}
                        onChange={(e) => updateCell(rIdx, it.item_no, e.target.value === "" ? "" : Number(e.target.value))}
                        className="w-24 text-center px-1 py-1 border border-neutral-300 dark:border-neutral-600 rounded dark:bg-neutral-700"
                      />
                    ) : (
                      <select
                        value={String(val || "OK")}
                        onChange={(e) => updateCell(rIdx, it.item_no, e.target.value)}
                        className="px-2 py-1 border border-neutral-300 dark:border-neutral-600 rounded dark:bg-neutral-700"
                      >
                        <option value="OK">OK</option>
                        <option value="NG">NG</option>
                      </select>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
