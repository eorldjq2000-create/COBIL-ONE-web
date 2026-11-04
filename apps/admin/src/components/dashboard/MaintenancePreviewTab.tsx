'use client';

import { ExternalLink } from 'lucide-react';

interface Props {
  previewMsg: string;
  onPreviewMsgChange: (msg: string) => void;
}

export function MaintenancePreviewTab({ previewMsg, onPreviewMsgChange }: Props) {
  const previewUrl = `/ko/maintenance-preview?msg=${encodeURIComponent(previewMsg)}`;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-gray-600 dark:text-gray-400 font-medium">미리보기 안내 문구:</span>
        <a
          href={previewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-blue-600 hover:underline font-semibold"
        >
          새 창으로 열기 <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
      <input
        type="text"
        value={previewMsg}
        onChange={(e) => onPreviewMsgChange(e.target.value)}
        className="w-full p-2 border rounded dark:bg-neutral-800 dark:border-neutral-700"
      />
      <div className="border rounded-lg overflow-hidden h-64 bg-gray-100 dark:bg-neutral-950">
        <iframe src={previewUrl} title="고객 화면 미리보기" className="w-full h-full border-0" />
      </div>
    </div>
  );
}
