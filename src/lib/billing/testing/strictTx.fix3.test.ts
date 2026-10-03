import { describe, expect, it } from 'vitest';
import { createStrictTx } from './strictTx';

describe('StrictTransaction 자체 검증 (3차 8번)', () => {
  it('쓰기(set) 수행 후 get 호출 시 reads before writes 에러를 던진다', async () => {
    const tx = createStrictTx();
    tx.set({ path: 'Companies/TEST' }, { name: 'Test' });
    await expect(tx.get({ path: 'Companies/TEST' })).rejects.toThrow('reads before writes');
  });

  it('쓰기(update) 수행 후 getAll 호출 시에도 reads before writes 에러를 던진다', async () => {
    const tx = createStrictTx();
    tx.update({ path: 'Companies/TEST' }, { name: 'Updated' });
    await expect(tx.getAll({ path: 'Companies/TEST' })).rejects.toThrow('reads before writes');
  });
});
