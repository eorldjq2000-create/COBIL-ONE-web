import { GoogleGenAI, type Part } from '@google/genai';
import { getGeminiKeys } from '@/lib/geminiKeys';
import {
  TradeAdapterError,
  TradeFile,
} from './tradeAdapterTypes';

export interface GeminiRequest {
  model: string;
  systemInstruction: string;
  files: TradeFile[];
  prompt: string;
  schema: object;
  timeoutMs: number;
}

export type GeminiTransport = (req: GeminiRequest) => Promise<string>;

export interface GeminiTransportDeps {
  getKeys: () => Promise<string[]>;
  random?: () => number;
  clientFactory?: (apiKeyVal: string) => {
    models: {
      generateContent(params: unknown): Promise<{ text?: string }>;
    };
  };
}

export function createGeminiTransport(deps: GeminiTransportDeps): GeminiTransport {
  const getRandom = deps.random ?? Math.random;
  const getClient = deps.clientFactory ?? ((k) => new GoogleGenAI({ apiKey: k }));

  return async function geminiTransport(req: GeminiRequest): Promise<string> {
    const keyList = await deps.getKeys();
    if (!keyList || keyList.length === 0) {
      throw new TradeAdapterError('NOT_CONFIGURED');
    }

    const idx = Math.floor(getRandom() * keyList.length);
    const chosen = keyList[idx];

    const client = getClient(chosen);

    try {
      const parts: Part[] = req.files.map((f) => ({
        inlineData: {
          mimeType: f.mime,
          data: Buffer.from(f.bytes).toString('base64'),
        },
      }));
      parts.push({ text: req.prompt });

      const response = await client.models.generateContent({
        model: req.model,
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        config: {
          systemInstruction: req.systemInstruction,
          temperature: 0,
          responseMimeType: 'application/json',
          responseJsonSchema: req.schema,
          abortSignal: AbortSignal.timeout(req.timeoutMs),
        },
      });

      const responseText = response.text;
      if (typeof responseText !== 'string' || responseText === '') {
        throw new TradeAdapterError('EXTRACT_FAILED');
      }

      return responseText;
    } catch (err: unknown) {
      if (err instanceof TradeAdapterError) {
        throw err;
      }
      if (
        err &&
        typeof err === 'object' &&
        'name' in err &&
        ((err as { name: unknown }).name === 'TimeoutError' ||
          (err as { name: unknown }).name === 'AbortError')
      ) {
        throw new TradeAdapterError('TIMEOUT');
      }
      throw new TradeAdapterError('EXTRACT_FAILED');
    }
  };
}

export function createDefaultGeminiTransport(db?: unknown): GeminiTransport {
  return createGeminiTransport({
    getKeys: () => getGeminiKeys(db),
  });
}
