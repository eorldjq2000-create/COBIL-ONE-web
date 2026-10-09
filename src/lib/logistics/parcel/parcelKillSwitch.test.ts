import { describe, it, expect } from 'vitest';
import { isParcelIssueEnabled, readParcelKillSwitchInTx } from './parcelKillSwitch';

describe('parcelKillSwitch', () => {
  const createMockDb = (exists: boolean, data?: any, shouldThrow = false) => ({
    collection: (colName: string) => {
      expect(colName).toBe('System_Config');
      return {
        doc: (docName: string) => {
          expect(docName).toBe('MasterAPIs');
          return {
            get: async () => {
              if (shouldThrow) throw new Error('Firestore connection failed');
              return {
                exists,
                data: () => data || {},
              };
            },
          };
        },
      };
    },
  });

  const createMockTx = (exists: boolean, data?: any, shouldThrow = false) => ({
    get: async (ref: any) => {
      if (shouldThrow) throw new Error('Firestore tx get failed');
      return {
        exists,
        data: () => data || {},
      };
    },
  });

  it('문서가 없으면 true를 반환한다 (기본 켜짐)', async () => {
    const db = createMockDb(false);
    expect(await isParcelIssueEnabled(db)).toBe(true);

    const tx = createMockTx(false);
    expect(await readParcelKillSwitchInTx(tx, db)).toBe(true);
  });

  it('문서는 있지만 kill_switches.parcel_issue 필드가 없으면 true를 반환한다', async () => {
    const db = createMockDb(true, { kill_switches: {} });
    expect(await isParcelIssueEnabled(db)).toBe(true);

    const tx = createMockTx(true, { kill_switches: {} });
    expect(await readParcelKillSwitchInTx(tx, db)).toBe(true);
  });

  it('kill_switches.parcel_issue가 false이면 false를 반환한다', async () => {
    const db = createMockDb(true, { kill_switches: { parcel_issue: false } });
    expect(await isParcelIssueEnabled(db)).toBe(false);

    const tx = createMockTx(true, { kill_switches: { parcel_issue: false } });
    expect(await readParcelKillSwitchInTx(tx, db)).toBe(false);
  });

  it('읽기 도중 예외가 발생하면 false를 반환한다 (fail-closed)', async () => {
    const db = createMockDb(true, {}, true);
    expect(await isParcelIssueEnabled(db)).toBe(false);

    const tx = createMockTx(true, {}, true);
    expect(await readParcelKillSwitchInTx(tx, db)).toBe(false);
  });

  it('db나 tx가 null/undefined이면 false를 반환한다', async () => {
    expect(await isParcelIssueEnabled(null)).toBe(false);
    expect(await readParcelKillSwitchInTx(null, {})).toBe(false);
  });
});
