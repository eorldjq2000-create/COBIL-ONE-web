// ponytail: 인스턴스 메모리, 서버리스 여러 인스턴스 간 보존 안 됨
// 상태코드 100·110·300·400·500·510 은 모의 전용 가짜 번호
import type { ProviderInvoice } from './providerInvoice';
import type { MgtKeyType } from './schema';
import {
  type TaxInvoiceProvider,
  type TaxInvoiceCancelProvider,
  type IssueResult,
  type CancelResult,
  type GetInfoResult,
  isCorpNum,
  isMgtKey,
  isMemo,
  failOf,
  invalidInput,
} from './provider';

export interface MockRecord {
  scenario: 'SUCCESS' | 'NTS_FAILED';
  polls: number;
  reverseScenario: 'ISSUED' | 'REFUSED' | null;
  canceled: boolean;
}

export type MockStore = Map<string, MockRecord>;
export const defaultMockStore: MockStore = new Map();

export function resetMockStore(store?: MockStore): void {
  (store !== undefined ? store : defaultMockStore).clear();
}

function makeStorageKey(mgtKeyType: MgtKeyType, corpNum: string, mgtKey: string): string {
  return `${mgtKeyType}|${corpNum}|${mgtKey}`;
}

function generateMockApprovalNo(corpNum: string, mgtKey: string): string {
  let acc = 0;
  for (let i = 0; i < corpNum.length; i++) {
    acc = (acc * 31 + corpNum.charCodeAt(i)) >>> 0;
  }
  for (let i = 0; i < mgtKey.length; i++) {
    acc = (acc * 31 + mgtKey.charCodeAt(i)) >>> 0;
  }
  let s = String(acc).padStart(10, '0');
  while (s.length < 24) {
    s += String((Number(s.slice(-6)) * 13 + 7) % 1000000).padStart(6, '0');
  }
  return s.slice(0, 24);
}

export function createMockProvider(store?: MockStore): TaxInvoiceProvider & TaxInvoiceCancelProvider {
  const currentStore = store !== undefined ? store : defaultMockStore;

  return {
    id: 'mock',

    async registIssue(corpNum: string, mgtKey: string, inv: ProviderInvoice): Promise<IssueResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');
      if (!inv || inv.chargeDirection !== 'SELL') return invalidInput('invoice');
      if (inv.invoicerCorpNum !== corpNum) return failOf('CORPNUM_MISMATCH', false, '사업자번호가 서로 다릅니다');

      const key = makeStorageKey('SELL', corpNum, mgtKey);
      if (currentStore.has(key)) return failOf('DUPLICATE_MGT_KEY', false, '이미 등록된 관리번호입니다');

      const lastChar = corpNum.slice(-1);
      if (lastChar === '1') return failOf('MOCK_REJECTED', false, '모의 발행 거부');

      const scenario = lastChar === '3' ? 'NTS_FAILED' : 'SUCCESS';
      currentStore.set(key, { scenario, polls: 0, reverseScenario: null, canceled: false });
      if (lastChar === '2') return { ok: 'unknown', code: 'NETWORK_OR_TIMEOUT', message: '모의 결과 불명' };
      return { ok: true, ntsConfirmNum: null };
    },

    async registRequest(corpNum: string, mgtKey: string, inv: ProviderInvoice): Promise<IssueResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');
      if (!inv || inv.chargeDirection !== 'BUY') return invalidInput('invoice');
      if (inv.invoiceeCorpNum !== corpNum) return failOf('CORPNUM_MISMATCH', false, '사업자번호가 서로 다릅니다');

      const key = makeStorageKey('BUY', corpNum, mgtKey);
      if (currentStore.has(key)) return failOf('DUPLICATE_MGT_KEY', false, '이미 등록된 관리번호입니다');

      const lastChar = corpNum.slice(-1);
      if (lastChar === '1') return failOf('MOCK_REJECTED', false, '모의 발행 거부');

      const reverseScenario = lastChar === '4' ? 'REFUSED' : 'ISSUED';
      currentStore.set(key, { scenario: 'SUCCESS', polls: 0, reverseScenario, canceled: false });
      return { ok: true, ntsConfirmNum: null };
    },

    async cancelRequest(corpNum: string, mgtKeyType: 'BUY', mgtKey: string, memo: string): Promise<CancelResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');
      if (!isMemo(memo)) return invalidInput('memo');

      const key = makeStorageKey(mgtKeyType, corpNum, mgtKey);
      const record = currentStore.get(key);
      if (!record || record.polls >= 2 || record.canceled) {
        return failOf('PROVIDER_REJECTED', false, '취소할 수 없는 상태입니다');
      }

      record.canceled = true;
      return { ok: true };
    },

    async cancelIssue(corpNum: string, mgtKeyType: MgtKeyType, mgtKey: string, memo: string): Promise<CancelResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (mgtKeyType !== 'SELL' && mgtKeyType !== 'BUY') return invalidInput('mgtKey');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');
      if (!isMemo(memo)) return invalidInput('memo');

      const key = makeStorageKey(mgtKeyType, corpNum, mgtKey);
      const record = currentStore.get(key);
      if (!record || record.polls >= 2 || record.canceled) {
        return failOf('PROVIDER_REJECTED', false, '취소할 수 없는 상태입니다');
      }

      record.canceled = true;
      return { ok: true };
    },

    async getInfo(corpNum: string, mgtKeyType: MgtKeyType, mgtKey: string): Promise<GetInfoResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (mgtKeyType !== 'SELL' && mgtKeyType !== 'BUY') return invalidInput('mgtKey');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');

      const key = makeStorageKey(mgtKeyType, corpNum, mgtKey);
      const record = currentStore.get(key);
      if (!record) return { ok: true, notFound: true };

      record.polls += 1;

      if (mgtKeyType === 'SELL') {
        if (record.polls === 1) {
          return { ok: true, notFound: false, state: { stateCode: 100, ntsStatus: 'WAITING', ntsConfirmNum: null, ntsResultCode: null, reverse: null } };
        }
        if (record.scenario === 'NTS_FAILED') {
          return { ok: true, notFound: false, state: { stateCode: 400, ntsStatus: 'FAILED', ntsConfirmNum: null, ntsResultCode: 'MOCK_NTS_FAILED', reverse: null } };
        }
        return {
          ok: true,
          notFound: false,
          state: { stateCode: 300, ntsStatus: 'SUCCESS', ntsConfirmNum: generateMockApprovalNo(corpNum, mgtKey), ntsResultCode: null, reverse: null },
        };
      }

      if (record.canceled) {
        return { ok: true, notFound: false, state: { stateCode: 500, ntsStatus: 'WAITING', ntsConfirmNum: null, ntsResultCode: null, reverse: 'CANCELED' } };
      }
      if (record.polls === 1) {
        return { ok: true, notFound: false, state: { stateCode: 110, ntsStatus: 'WAITING', ntsConfirmNum: null, ntsResultCode: null, reverse: 'REQUESTED' } };
      }
      if (record.reverseScenario === 'REFUSED') {
        return { ok: true, notFound: false, state: { stateCode: 510, ntsStatus: 'FAILED', ntsConfirmNum: null, ntsResultCode: null, reverse: 'REFUSED' } };
      }
      return {
        ok: true,
        notFound: false,
        state: { stateCode: 300, ntsStatus: 'SUCCESS', ntsConfirmNum: generateMockApprovalNo(corpNum, mgtKey), ntsResultCode: null, reverse: 'ISSUED' },
      };
    },
  };
}
