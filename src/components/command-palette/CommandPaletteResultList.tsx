import { Lock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { SearchItem } from "@/data/searchableShortcuts";
import { hasPermission } from "@/utils/permissions";
import { hasModuleForUser } from "@/hooks/sidebar/hasModuleForUser";

interface CommandPaletteResultListProps {
  results: SearchItem[];
  query: string;
  isAiActive: boolean;
  appUser: any;
  onSelectShortcut: (item: SearchItem) => void;
}

export default function CommandPaletteResultList({
  results,
  query,
  isAiActive,
  appUser,
  onSelectShortcut,
}: CommandPaletteResultListProps) {
  const { t } = useLanguage();

  if (results.length > 0) {
    return (
      <div className="space-y-1">
        <div className="px-3 text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
          {t("검색 결과")}
        </div>
        {results.map((item, idx) => {
          const isSubLocked =
            item.moduleId !== "core" &&
            !hasModuleForUser(appUser, item.moduleId);
          const isPermLocked = item.permissionKey
            ? !hasPermission(appUser as any, item.permissionKey as any)
            : false;
          const isLocked = isSubLocked || isPermLocked;

          return (
            <button
              key={idx}
              onClick={() => onSelectShortcut(item)}
              className={`w-full text-left flex items-center justify-between p-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors group ${
                isLocked ? "opacity-60" : ""
              }`}
            >
              <div>
                <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  {t(item.name)}
                </div>
                <div className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">
                  {t(item.desc)}
                </div>
              </div>
              {isLocked ? (
                <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0 bg-orange-100 dark:bg-orange-950/50 p-0.5 rounded" />
              ) : (
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                  {t("바로가기")}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  if (query && !isAiActive) {
    return (
      <div className="text-center py-6 text-sm text-neutral-400">
        {t("일치하는 메뉴가 없습니다.")}
      </div>
    );
  }

  if (!query) {
    return (
      <div className="p-3 text-xs text-neutral-400 dark:text-neutral-500 leading-relaxed">
        <div className="font-bold text-neutral-500 dark:text-neutral-400 mb-1.5">{t("검색 팁")}</div>
        <ul className="space-y-1 list-disc list-inside">
          <li>
            <span className="font-semibold">{t("회계, BOM, 급여, 연차")}</span>{" "}
            {t("등을 입력하여 빠르게 메뉴로 이동해 보세요.")}
          </li>
          <li>{t("로컬 AI 모드가 켜진 경우, ERP 질문을 자유롭게 입력해 답변을 구해보세요.")}</li>
          <li>
            <kbd className="px-1 py-0.5 border rounded bg-neutral-100 dark:bg-neutral-800 text-[10px]">
              Esc
            </kbd>
            {t("를 누르면 창이 닫힙니다.")}
          </li>
        </ul>
      </div>
    );
  }

  return null;
}
