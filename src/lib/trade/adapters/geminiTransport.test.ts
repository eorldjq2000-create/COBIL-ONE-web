import { describe, expect, it, vi } from 'vitest';
import { createGeminiTransport } from './geminiTransport';
import { TradeAdapterError, TradeFile } from './tradeAdapterTypes';

describe('geminiTransport', () => {
  it('키 2개일 때 random 주입(0 -> 첫 키, 0.99 -> 둘째 키)으로 올바른 키만 clientFactory 에 전달한다', async () => {
    const factoryCalls: string[] = [];
    const makeClient = (k: string) => {
      factoryCalls.push(k);
      return {
        models: {
          generateContent: vi.fn().mockResolvedValue({ text: '{"ok":true}' }),
        },
      };
    };

    const dummyFile: TradeFile = { bytes: new Uint8Array([1, 2, 3]), mime: 'image/png' };
    const req = {
      model: 'gemini-test',
      systemInstruction: 'sys',
      files: [dummyFile],
      prompt: 'prompt',
      schema: { type: 'object' },
      timeoutMs: 5000,
    };

    const transport1 = createGeminiTransport({
      getKeys: async () => ['KEY-A', 'KEY-B'],
      random: () => 0,
      clientFactory: makeClient,
    });
    await transport1(req);
    expect(factoryCalls[0]).toBe('KEY-A');

    const transport2 = createGeminiTransport({
      getKeys: async () => ['KEY-A', 'KEY-B'],
      random: () => 0.99,
      clientFactory: makeClient,
    });
    await transport2(req);
    expect(factoryCalls[1]).toBe('KEY-B');
  });

  it('키 0개이면 NOT_CONFIGURED 를 던지고 generateContent 호출이 0회이다', async () => {
    const generateContent = vi.fn();
    const transport = createGeminiTransport({
      getKeys: async () => [],
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      transport({
        model: 'm',
        systemInstruction: 'sys',
        files: [],
        prompt: 'p',
        schema: {},
        timeoutMs: 1000,
      })
    ).rejects.toThrow(TradeAdapterError);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('generateContent 인자가 스펙과 정확히 일치해야 한다 (model, contents, inlineData base64, config 등)', async () => {
    let capturedParams: any = null;
    const generateContent = vi.fn().mockImplementation((params) => {
      capturedParams = params;
      return Promise.resolve({ text: '{"hello":"world"}' });
    });

    const file1: TradeFile = { bytes: new Uint8Array([10, 20, 30]), mime: 'image/jpeg' };
    const schemaObj = { type: 'object', properties: { test: { type: 'string' } } };

    const transport = createGeminiTransport({
      getKeys: async () => ['SECRET-KEY-1'],
      clientFactory: () => ({ models: { generateContent } }),
    });

    const res = await transport({
      model: 'gemini-trade',
      systemInstruction: 'Be helpful',
      files: [file1],
      prompt: 'Parse this',
      schema: schemaObj,
      timeoutMs: 4000,
    });

    expect(res).toBe('{"hello":"world"}');
    expect(capturedParams.model).toBe('gemini-trade');
    expect(capturedParams.contents[0].role).toBe('user');
    expect(capturedParams.contents[0].parts).toHaveLength(2);
    expect(capturedParams.contents[0].parts[0].inlineData).toEqual({
      mimeType: 'image/jpeg',
      data: Buffer.from([10, 20, 30]).toString('base64'),
    });
    expect(capturedParams.contents[0].parts[1]).toEqual({ text: 'Parse this' });
    expect(capturedParams.config.systemInstruction).toBe('Be helpful');
    expect(capturedParams.config.temperature).toBe(0);
    expect(capturedParams.config.responseMimeType).toBe('application/json');
    expect(capturedParams.config.responseJsonSchema).toBe(schemaObj);
    expect(capturedParams.config.abortSignal).toBeDefined();
  });

  it('실패 시 다른 키로 재시도하지 않는다 (generateContent 호출 정확히 1회)', async () => {
    const generateContent = vi.fn().mockRejectedValue(new Error('Network error'));
    const transport = createGeminiTransport({
      getKeys: async () => ['KEY-1', 'KEY-2'],
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      transport({
        model: 'm',
        systemInstruction: 's',
        files: [],
        prompt: 'p',
        schema: {},
        timeoutMs: 1000,
      })
    ).rejects.toThrow(TradeAdapterError);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('TimeoutError 또는 AbortError 발생 시 TIMEOUT 을 던진다', async () => {
    const transport = createGeminiTransport({
      getKeys: async () => ['K1'],
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockRejectedValue({ name: 'TimeoutError', message: 'timed out' }),
        },
      }),
    });

    try {
      await transport({
        model: 'm',
        systemInstruction: 's',
        files: [],
        prompt: 'p',
        schema: {},
        timeoutMs: 1000,
      });
      expect.fail('should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeAdapterError);
      expect(err.code).toBe('TIMEOUT');
      expect(err.message).toBe('TIMEOUT');
    }
  });

  it('일반 오류 시 EXTRACT_FAILED 던지고 원문 메시지가 유출되지 않으며, text 가 비었을 때도 EXTRACT_FAILED', async () => {
    const sensitiveErrorMsg = 'SENSITIVE_DB_URL_WITH_CREDENTIALS';
    const transportFail = createGeminiTransport({
      getKeys: async () => ['SUPER_SECRET_KEY'],
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockRejectedValue(new Error(sensitiveErrorMsg)),
        },
      }),
    });

    try {
      await transportFail({
        model: 'm',
        systemInstruction: 's',
        files: [],
        prompt: 'p',
        schema: {},
        timeoutMs: 1000,
      });
      expect.fail('should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeAdapterError);
      expect(err.code).toBe('EXTRACT_FAILED');
      expect(err.message).toBe('EXTRACT_FAILED');
      expect(JSON.stringify(err)).not.toContain(sensitiveErrorMsg);
      expect(JSON.stringify(err)).not.toContain('SUPER_SECRET_KEY');
    }

    const transportEmpty = createGeminiTransport({
      getKeys: async () => ['K1'],
      clientFactory: () => ({
        models: {
          generateContent: vi.fn().mockResolvedValue({ text: '' }),
        },
      }),
    });
    await expect(
      transportEmpty({
        model: 'm',
        systemInstruction: 's',
        files: [],
        prompt: 'p',
        schema: {},
        timeoutMs: 1000,
      })
    ).rejects.toThrow(TradeAdapterError);
  });
});
