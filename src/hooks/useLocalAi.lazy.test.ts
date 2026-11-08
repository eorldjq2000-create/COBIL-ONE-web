import { describe, it, expect } from 'vitest';
import { LocalAiManager } from '@/lib/webllm';

describe('LocalAiManager and useLocalAi lazy loading', () => {
  it('LocalAiManager 인스턴스 생성 시 @mlc-ai/web-llm을 즉시 로드하지 않는다', () => {
    const manager = LocalAiManager.getInstance();
    expect(manager).toBeDefined();
    expect(manager.isLoaded()).toBe(false);
  });

  it('Node/SSR 환경에서 isWebGPUSupported는 false를 안전하게 반환한다', () => {
    const manager = LocalAiManager.getInstance();
    expect(manager.isWebGPUSupported()).toBe(false);
  });

  it('WebGPU 미지원 환경에서 initEngine 호출 시 올바른 예외를 발생시킨다', async () => {
    const manager = LocalAiManager.getInstance();
    await expect(manager.initEngine()).rejects.toThrow(
      '이 브라우저/기기는 WebGPU를 지원하지 않아 로컬 AI 구동이 불가능합니다.'
    );
  });
});
