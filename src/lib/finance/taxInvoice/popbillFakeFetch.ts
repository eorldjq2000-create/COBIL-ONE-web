import type { PopbillFetch } from './popbillTransport';

export type FakeStep =
  | { status: number; headers?: Record<string, string>; body: string }
  | { throws: Error }
  | { hang: true };

export interface RecordedCall {
  url: string;
  init?: RequestInit;
}

export function makeFakeFetch(script: readonly FakeStep[]): {
  fetch: PopbillFetch;
  calls: RecordedCall[];
} {
  const steps = [...script];
  const calls: RecordedCall[] = [];

  const fakeFetch: PopbillFetch = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    if (steps.length === 0) {
      throw new Error('UNSCRIPTED_CALL');
    }
    const step = steps.shift()!;
    if ('throws' in step) {
      throw step.throws;
    }
    if ('hang' in step) {
      return new Promise<Response>((_, reject) => {
        if (init && init.signal && init.signal.aborted) {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
          return;
        }
        if (init && init.signal) {
          init.signal.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }
      });
    }

    const headers = new Headers(step.headers);
    return new Response(step.body, {
      status: step.status,
      headers,
    });
  };

  return { fetch: fakeFetch, calls };
}
