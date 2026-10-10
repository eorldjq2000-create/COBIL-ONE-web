import {
  TradeExtractor,
  FieldRetryExtractor,
} from '@/lib/trade/adapters/tradeAdapterTypes';
import { createGeminiExtractor } from '@/lib/trade/adapters/tradeExtractor';
import { createDefaultGeminiTransport } from '@/lib/trade/adapters/geminiTransport';
import { createDefaultUpstageRetry } from '@/lib/trade/adapters/fieldRetry';

export function createDefaultTradeEngines(db: any): {
  extractor: TradeExtractor;
  retryer: FieldRetryExtractor;
} {
  const extractor = createGeminiExtractor({
    transport: createDefaultGeminiTransport(db),
  });
  const retryer = createDefaultUpstageRetry(db);

  return { extractor, retryer };
}
