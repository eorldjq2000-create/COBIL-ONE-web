import { describe, it, expect } from 'vitest';
import { runParcelCron } from './runner';

describe('parcelCron runner tests', () => {
  it('③ 단계에 무한 대기를 주입해도 ④ 단계가 같은 호출에서 실행된다 (기아 방지)', async () => {
    const mockDb = {};
    let cleanupExecuted = false;

    const result = await runParcelCron(mockDb, Date.now(), {
      trackingStage: async () => {
        // 끝나지 않는 무한 대기 Promise
        return new Promise(() => {});
      },
      cleanupStage: async () => {
        cleanupExecuted = true;
        return { stage: 'cleanup', ok: true, processed: 5, skipped: 0 };
      },
      budgets: {
        tracking: 40, // 40ms 예산
      },
    });

    expect(result.stages).toHaveLength(4);
    expect(result.stages[2].stage).toBe('tracking');
    expect(result.stages[2].ok).toBe(false);
    expect(result.stages[2].code).toBe('TIMEOUT');

    expect(result.stages[3].stage).toBe('cleanup');
    expect(result.stages[3].ok).toBe(true);
    expect(result.stages[3].processed).toBe(5);
    expect(cleanupExecuted).toBe(true);
  });

  it('① 단계에서 예외가 발생해도 ②③④ 단계가 실행된다', async () => {
    const mockDb = {};
    const executed: string[] = [];

    const result = await runParcelCron(mockDb, Date.now(), {
      recoverStage: async () => {
        throw new Error('Database crash during recover');
      },
      relookupStage: async () => {
        executed.push('relookup');
        return { stage: 'relookup', ok: true, processed: 1, skipped: 0 };
      },
      trackingStage: async () => {
        executed.push('tracking');
        return { stage: 'tracking', ok: true, processed: 2, skipped: 0 };
      },
      cleanupStage: async () => {
        executed.push('cleanup');
        return { stage: 'cleanup', ok: true, processed: 3, skipped: 0 };
      },
    });

    expect(result.stages).toHaveLength(4);
    expect(result.stages[0].stage).toBe('recover');
    expect(result.stages[0].ok).toBe(false);
    expect(result.stages[0].code).toBe('STAGE_ERROR');

    expect(result.stages[1].stage).toBe('relookup');
    expect(result.stages[1].ok).toBe(true);

    expect(result.stages[2].stage).toBe('tracking');
    expect(result.stages[2].ok).toBe(true);

    expect(result.stages[3].stage).toBe('cleanup');
    expect(result.stages[3].ok).toBe(true);

    expect(executed).toEqual(['relookup', 'tracking', 'cleanup']);
  });
});
