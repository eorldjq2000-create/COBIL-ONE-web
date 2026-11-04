import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DocEmptyState from './DocEmptyState';
import DocFeatureOffState from './DocFeatureOffState';
import DocQuotaBar from './DocQuotaBar';
import DocFolderTree from './DocFolderTree';
import { DocFolder } from '@/lib/docs/docTypes';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
  }),
}));

describe('Doc UI Components', () => {
  it('DocEmptyState: 빈 폴더 상태 안내 및 올리기 버튼 렌더링', () => {
    const htmlWithWrite = renderToStaticMarkup(
      React.createElement(DocEmptyState, { canWrite: true, onUpload: () => {} })
    );
    expect(htmlWithWrite).toContain('문서가 없습니다');
    expect(htmlWithWrite).toContain('올리기');

    const htmlReadOnly = renderToStaticMarkup(
      React.createElement(DocEmptyState, { canWrite: false })
    );
    expect(htmlReadOnly).toContain('문서가 없습니다');
    expect(htmlReadOnly).not.toContain('올리기');
  });

  it('DocFeatureOffState: 기능 플래그 off 시 준비 중 안내 문구 렌더링', () => {
    const html = renderToStaticMarkup(React.createElement(DocFeatureOffState));
    expect(html).toContain('사내 문서함');
    expect(html).toContain('문서함은 준비 중입니다. 지금은 결재 첨부로 보관해 주세요.');
  });

  it('DocQuotaBar: 저장소 미연결 시 경고 띠 렌더링', () => {
    const html = renderToStaticMarkup(
      React.createElement(DocQuotaBar, { usage: null, isStorageMissing: true })
    );
    expect(html).toContain('파일 저장소가 아직 연결되지 않았습니다. 관리자에게 문의하세요.');
  });

  it('DocQuotaBar: 용량 정보 정상 렌더링', () => {
    const usage = {
      bytes_total: 1048576, // 1MB
      doc_count: 5,
      max_bytes: 5368709120, // 5GB
    };
    const html = renderToStaticMarkup(
      React.createElement(DocQuotaBar, { usage, isStorageMissing: false })
    );
    expect(html).toContain('저장 용량');
    expect(html).toContain('1 MB');
    expect(html).toContain('5 GB');
  });

  it('DocFolderTree: 폴더 목록 및 제한된 폴더 잠금 아이콘 렌더링', () => {
    const folders: DocFolder[] = [
      {
        id: 'f-1',
        name: '규정',
        parent_id: null,
        depth: 1,
        access: { mode: 'ALL' },
        managers: [],
      },
      {
        id: 'f-2',
        name: '계약서',
        parent_id: null,
        depth: 1,
        access: { mode: 'LIST', departments: ['법무'] },
        managers: [],
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(DocFolderTree, {
        folders,
        selectedFolderId: 'f-1',
        onSelectFolder: () => {},
      })
    );
    expect(html).toContain('전체 문서');
    expect(html).toContain('규정');
    expect(html).toContain('계약서');
    expect(html).toContain('제한된 폴더');
  });
});
