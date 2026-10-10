import { guardExtractResponse } from '../extractResponseGuard';
import { buildFlatSchema } from './tradeFieldSpecs';
import {
  FieldRetryExtractor,
  TRADE_LIMITS,
  TradeAdapterError,
  TradeDocType,
  TradeFile,
} from './tradeAdapterTypes';

export const UPSTAGE_ENDPOINT = 'https://api.upstage.ai/v1/information-extraction';
export const UPSTAGE_MODEL = 'information-extract';
export const UPSTAGE_SCHEMA_NAME = 'trade_fields';

export async function readUpstageKey(db: { collection: (n: string) => any }): Promise<string> {
  if (!db || typeof db.collection !== 'function') {
    throw new TradeAdapterError('NOT_CONFIGURED');
  }

  try {
    const snap = await db.collection('system_config').doc('global_apis').get();
    if (!snap || !snap.exists) {
      throw new TradeAdapterError('NOT_CONFIGURED');
    }
    const data = typeof snap.data === 'function' ? snap.data() : snap.data;
    const candidate = data?.upstage_key;
    if (typeof candidate !== 'string' || candidate.trim() === '') {
      throw new TradeAdapterError('NOT_CONFIGURED');
    }
    return candidate.trim();
  } catch (err: unknown) {
    if (err instanceof TradeAdapterError) {
      throw err;
    }
    throw new TradeAdapterError('NOT_CONFIGURED');
  }
}

export interface UpstageRetryDeps {
  getKey: () => Promise<string>;
  fetchFn?: typeof fetch;
}

export function createUpstageRetry(deps: UpstageRetryDeps): FieldRetryExtractor {
  const fetchImpl = deps.fetchFn ?? fetch;

  return {
    async retry(i: {
      file: TradeFile;
      docType: TradeDocType;
      fieldNames: string[];
    }): Promise<{ fields: Record<string, { value: unknown }> }> {
      const flatSchema = buildFlatSchema(i.docType, i.fieldNames);

      if (
        !i.file ||
        !i.file.bytes ||
        i.file.bytes.length === 0 ||
        i.file.bytes.length > TRADE_LIMITS.maxFileBytes
      ) {
        throw new TradeAdapterError('RETRY_FAILED');
      }

      const tokenString = await deps.getKey();
      const base64Payload = Buffer.from(i.file.bytes).toString('base64');

      let response: Response;
      try {
        response = await fetchImpl(UPSTAGE_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenString}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: UPSTAGE_MODEL,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'image_url',
                    image_url: {
                      url: `data:application/octet-stream;base64,${base64Payload}`,
                    },
                  },
                ],
              },
            ],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: UPSTAGE_SCHEMA_NAME,
                schema: flatSchema,
              },
            },
          }),
          signal: AbortSignal.timeout(TRADE_LIMITS.retryTimeoutMs),
        });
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
        throw new TradeAdapterError('RETRY_FAILED');
      }

      if (!response.ok) {
        throw new TradeAdapterError('RETRY_FAILED');
      }

      let parsedBody: any;
      try {
        parsedBody = await response.json();
      } catch {
        throw new TradeAdapterError('RETRY_FAILED');
      }

      const content = parsedBody?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        throw new TradeAdapterError('RETRY_FAILED');
      }

      const guardRes = guardExtractResponse(content, { allowedFields: i.fieldNames });
      if (!guardRes.ok) {
        throw new TradeAdapterError('RETRY_FAILED');
      }

      const resultFields: Record<string, { value: unknown }> = {};
      for (const fn of i.fieldNames) {
        const item = guardRes.data.fields?.[fn];
        resultFields[fn] = { value: item ? item.value : null };
      }

      return { fields: resultFields };
    },
  };
}

export function createDefaultUpstageRetry(db: { collection: (n: string) => any }): FieldRetryExtractor {
  return createUpstageRetry({
    getKey: () => readUpstageKey(db),
  });
}
