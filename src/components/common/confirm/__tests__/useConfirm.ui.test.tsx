import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createConfirmManager,
  ConfirmProvider,
  defaultConfirmManager,
} from '../ConfirmProvider';
import { useConfirm } from '../useConfirm';

export function runConfirmTests() {
  describe('useConfirm & ConfirmProvider', () => {
    let manager: ReturnType<typeof createConfirmManager>;

    beforeEach(() => {
      manager = createConfirmManager();
      defaultConfirmManager.reset();
    });

    it('1. confirm = true: resolveCurrent(true) 반환값이 true 여야 한다', async () => {
      const promise = manager.confirm({
        title: '삭제 확인',
        message: '정말 삭제하시겠습니까?',
        confirmText: '삭제',
        danger: true,
      });

      const current = manager.getCurrent();
      expect(current).not.toBeNull();
      expect(current?.options.title).toBe('삭제 확인');
      expect(current?.options.message).toBe('정말 삭제하시겠습니까?');
      expect(current?.options.danger).toBe(true);

      manager.resolveCurrent(true);

      const result = await promise;
      expect(result).toBe(true);
      expect(manager.getCurrent()).toBeNull();
    });

    it('2. cancel = false: resolveCurrent(false) 반환값이 false 여야 한다', async () => {
      const promise = manager.confirm('작업을 취소하시겠습니까?');

      const current = manager.getCurrent();
      expect(current).not.toBeNull();
      expect(current?.options.message).toBe('작업을 취소하시겠습니까?');

      manager.resolveCurrent(false);

      const result = await promise;
      expect(result).toBe(false);
      expect(manager.getCurrent()).toBeNull();
    });

    it('3. Escape = false: handleEscape() 호출 시 false 로 즉시 해결되어야 한다', async () => {
      const promise = manager.confirm({
        message: 'Esc 키 테스트',
      });

      expect(manager.getCurrent()?.options.message).toBe('Esc 키 테스트');

      manager.handleEscape();

      const result = await promise;
      expect(result).toBe(false);
      expect(manager.getCurrent()).toBeNull();
    });

    it('4. 두 번 연속 호출 시 순서대로: queue 순서대로 처리되고 FIFO 보장되어야 한다', async () => {
      const p1 = manager.confirm({ message: '첫 번째 확인' });
      const p2 = manager.confirm({ message: '두 번째 확인' });

      expect(manager.getQueue().length).toBe(2);
      expect(manager.getCurrent()?.options.message).toBe('첫 번째 확인');

      manager.resolveCurrent(true);
      const res1 = await p1;
      expect(res1).toBe(true);

      expect(manager.getQueue().length).toBe(1);
      expect(manager.getCurrent()?.options.message).toBe('두 번째 확인');

      manager.resolveCurrent(false);
      const res2 = await p2;
      expect(res2).toBe(false);

      expect(manager.getCurrent()).toBeNull();
      expect(manager.getQueue().length).toBe(0);
    });

    it('5. Enter = true: handleEnter() 호출 시 true 로 해결되어야 한다', async () => {
      const promise = manager.confirm({ message: '엔터 키 테스트' });
      manager.handleEnter();
      const result = await promise;
      expect(result).toBe(true);
    });

    it('6. ConfirmProvider 렌더링 시 자식 컴포넌트가 정상 렌더되어야 한다', () => {
      const html = renderToStaticMarkup(
        <ConfirmProvider manager={manager}>
          <div id="child">테스트 자식</div>
        </ConfirmProvider>
      );
      expect(html).toContain('id="child"');
      expect(html).toContain('테스트 자식');
    });

    it('7. useConfirm 훅이 컨텍스트/기본 매니저의 confirm 함수를 반환해야 한다', () => {
      function Consumer() {
        const confirm = useConfirm();
        expect(typeof confirm).toBe('function');
        return <span>ok</span>;
      }
      const html = renderToStaticMarkup(<Consumer />);
      expect(html).toContain('ok');
    });
  });
}

runConfirmTests();

