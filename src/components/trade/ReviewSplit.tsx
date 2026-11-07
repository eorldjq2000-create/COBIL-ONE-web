import React, { useState, useEffect } from 'react';
import { DocView } from './tradeDocDetail.logic';
import { FileState } from './useTradeDocPanels';

export interface ReviewSplitProps {
  t: (k: string) => string;
  doc: DocView;
  filesState: FileState[];
  onLoadFile: (n: number) => void;
  page: number;
  onPage: (p: number) => void;
  lcPanel?: boolean;
  lcTable?: React.ReactNode;
  children: React.ReactNode;
}

const ZOOM_LEVELS = [0.75, 1, 1.25, 1.5, 2];

export default function ReviewSplit(props: ReviewSplitProps) {
  const { t, doc, filesState, onLoadFile, page, onPage, lcPanel, lcTable, children } = props;
  const [mobileTab, setMobileTab] = useState<'ORIGINAL' | 'FIELDS' | 'LC'>('ORIGINAL');
  const [zoomIdx, setZoomIdx] = useState(1);

  const isPdf = doc.files[0]?.mime === 'application/pdf';
  const fileIdx = isPdf ? 0 : Math.min(Math.max(0, page - 1), doc.files.length - 1);
  const currentFile = filesState[fileIdx] ?? { url: null, mime: null, status: 'idle' };
  const rawPages = doc.page_count ?? doc.files.length;
  const totalPages = typeof rawPages === 'number' && rawPages > 0 ? rawPages : 1;
  const fileMeta = doc.files[fileIdx];

  useEffect(() => {
    if (currentFile.status === 'idle') {
      onLoadFile(fileIdx);
    }
  }, [fileIdx, currentFile.status, onLoadFile]);

  const canPrev = page > 1;
  const canNext = page < totalPages;
  const isSafeUrl = typeof currentFile.url === 'string' && currentFile.url.startsWith('https://');

  const renderOriginal = () => {
    if (fileMeta && fileMeta.pages === null) {
      return (
        <div className="flex flex-col items-center justify-center p-8 text-neutral-500 text-sm">
          {t('원본은 검사가 끝난 뒤에 볼 수 있습니다')}
        </div>
      );
    }
    if (currentFile.status === 'loading') {
      return (
        <div className="flex items-center justify-center p-8 text-neutral-400 text-sm">
          {t('불러오는 중...')}
        </div>
      );
    }
    if (currentFile.status === 'error' || !isSafeUrl) {
      return (
        <div className="flex flex-col items-center justify-center p-8 text-neutral-500 text-sm gap-3">
          <p>{t('원본을 불러오지 못했습니다')}</p>
          <button
            type="button"
            onClick={() => onLoadFile(fileIdx)}
            className="px-4 py-2 bg-neutral-200 hover:bg-neutral-300 rounded text-xs font-medium min-h-[44px]"
          >
            {t('다시 시도')}
          </button>
        </div>
      );
    }

    return (
      <div className="relative w-full h-[600px] overflow-auto flex items-center justify-center bg-neutral-100 rounded border">
        {isPdf ? (
          <iframe
            src={`${currentFile.url}#page=${page}`}
            className="w-full h-full border-0"
            title={t('서류 원본')}
          />
        ) : (
          <div className="p-4 transition-transform duration-150" style={{ transform: `scale(${ZOOM_LEVELS[zoomIdx]})` }}>
            <img
              src={currentFile.url!}
              alt={t('서류 쪽 {p}').replace('{p}', String(page))}
              className="max-w-full h-auto shadow-sm rounded"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full">
      {/* 375px 모바일 탭 */}
      <div className="lg:hidden flex border-b border-neutral-200 mb-4 bg-white dark:bg-neutral-950 sticky top-0 z-10">
        <button
          type="button"
          onClick={() => setMobileTab('ORIGINAL')}
          className={`flex-1 py-3 text-xs font-semibold text-center border-b-2 min-h-[44px] ${
            mobileTab === 'ORIGINAL' ? 'border-primary-600 text-primary-600' : 'border-transparent text-neutral-500'
          }`}
        >
          {t('원본')}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('FIELDS')}
          className={`flex-1 py-3 text-xs font-semibold text-center border-b-2 min-h-[44px] ${
            mobileTab === 'FIELDS' ? 'border-primary-600 text-primary-600' : 'border-transparent text-neutral-500'
          }`}
        >
          {t('칸 {n}').replace('{n}', String(Object.keys(doc.fields).length))}
        </button>
        {lcPanel && (
          <button
            type="button"
            onClick={() => setMobileTab('LC')}
            className={`flex-1 py-3 text-xs font-semibold text-center border-b-2 min-h-[44px] ${
              mobileTab === 'LC' ? 'border-primary-600 text-primary-600' : 'border-transparent text-neutral-500'
            }`}
          >
            {t('대조')}
          </button>
        )}
      </div>

      {/* 데스크톱 분할 및 모바일 탭 뷰 */}
      <div className="lg:grid lg:grid-cols-2 lg:gap-6">
        {/* 원본 영역 */}
        <div className={`flex flex-col ${mobileTab === 'ORIGINAL' ? 'block' : 'hidden lg:block'}`}>
          <div className="flex items-center justify-between p-2 bg-neutral-50 rounded-t border border-b-0 border-neutral-200">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canPrev}
                onClick={() => onPage(page - 1)}
                className="px-3 py-1 bg-white dark:bg-neutral-950 border rounded text-xs font-medium disabled:opacity-40 min-h-[44px]"
              >
                {t('이전')}
              </button>
              <span className="text-xs font-semibold px-2 text-neutral-700">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={!canNext}
                onClick={() => onPage(page + 1)}
                className="px-3 py-1 bg-white dark:bg-neutral-950 border rounded text-xs font-medium disabled:opacity-40 min-h-[44px]"
              >
                {t('다음')}
              </button>
            </div>

            {!isPdf && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={zoomIdx === 0}
                  onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
                  className="px-2 py-1 bg-white dark:bg-neutral-950 border rounded text-xs disabled:opacity-40 min-h-[44px]"
                  title={t('축소')}
                >
                  -
                </button>
                <span className="text-xs px-1 text-neutral-600 font-mono">
                  {Math.round(ZOOM_LEVELS[zoomIdx] * 100)}%
                </span>
                <button
                  type="button"
                  disabled={zoomIdx === ZOOM_LEVELS.length - 1}
                  onClick={() => setZoomIdx((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))}
                  className="px-2 py-1 bg-white dark:bg-neutral-950 border rounded text-xs disabled:opacity-40 min-h-[44px]"
                  title={t('확대')}
                >
                  +
                </button>
              </div>
            )}
          </div>

          {renderOriginal()}
        </div>

        {/* 칸 목록 영역 */}
        <div className={`mt-4 lg:mt-0 ${mobileTab === 'FIELDS' ? 'block' : 'hidden lg:block'}`}>
          {children}
        </div>
      </div>

      {/* 모바일 대조 탭 전용 뷰 */}
      {lcPanel && (
        <div className={`mt-6 ${mobileTab === 'LC' ? 'block' : 'hidden lg:hidden'}`}>
          {lcTable}
        </div>
      )}
    </div>
  );
}
