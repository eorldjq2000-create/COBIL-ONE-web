"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { FolderClosed, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MoveItemsModalProps {
  isOpen: boolean;
  folders: { folder_id: string; folder_name: string; folder_type?: "GENERAL" | "CONSUMABLE" }[];
  onClose: () => void;
  onMove: (targetFolderId: string) => void;
}

export default function MoveItemsModal({
  isOpen,
  folders,
  onClose,
  onMove,
}: MoveItemsModalProps) {
    const { t } = useLanguage();
  const [selectedFolder, setSelectedFolder] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 animate-in zoom-in-95 duration-200">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex items-center justify-between">
          <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <FolderClosed className="w-5 h-5 text-blue-500" />
            {t('자재 폴더 이동')}</h3>
          <button onClick={onClose} className="p-1 hover:bg-neutral-250 dark:hover:bg-neutral-800 rounded-lg text-neutral-450">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <label htmlFor="moveitemsmodal-select-1" className="block text-sm font-bold text-neutral-750 dark:text-neutral-300">{t('이동할 목적지 폴더 선택')}</label>
          <select id="moveitemsmodal-select-1"
            value={selectedFolder}
            onChange={(e) => setSelectedFolder(e.target.value)}
            className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-305 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors font-bold text-neutral-800 dark:text-neutral-100"
          >
            <option value="">{t('폴더 선택...')}</option>
            {folders.map(f => (
              <option key={f.folder_id} value={f.folder_id}>
                {f.folder_name} ({f.folder_type === "CONSUMABLE" ? "소모품" : "일반"})
              </option>
            ))}
          </select>
        </div>

        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-205 dark:border-neutral-800 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-350 font-bold rounded-xl text-xs transition-colors"
          >
            {t('취소')}</button>
          <button
            onClick={() => {
              if (selectedFolder) {
                onMove(selectedFolder);
                setSelectedFolder("");
              }
            }}
            disabled={!selectedFolder}
            className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-colors shadow-lg shadow-blue-500/20 disabled:opacity-50"
          >
            {t('이동 실행')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
