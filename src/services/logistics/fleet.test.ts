import { beforeEach, describe, expect, it } from 'vitest';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import {
  createVehicle, updateVehicle, createDriver, updateDriver,
  normalizePlateNo, normalizeDriverPhone, maskDriverPhone,
} from './fleet';

describe('fleet service (Vehicles & Drivers)', () => {
  const cc = 'COMP-A';
  const actor = { uid: 'user-wh', userData: { company_code: cc, role: 'admin', branch: 'HQ' } };
  let dbStore: Map<string, any>;

  const getDoc = (p: string) => dbStore.get(p);
  const setDoc = (p: string, d: any) => dbStore.set(p, { ...d, _path: p });

  const createMockDb = () => {
    const makeRef = (path: string) => ({
      id: path.split('/').pop()!,
      path,
      get: async () => ({ exists: dbStore.has(path), data: () => dbStore.get(path) }),
      set: async (d: any) => setDoc(path, d),
      update: async (d: any) => setDoc(path, { ...getDoc(path), ...d }),
      delete: async () => dbStore.delete(path),
    });

    const collection = (p: string) => ({
      doc: (id?: string) => {
        const docId = id || `gen_${Math.random().toString(36).slice(2, 8)}`;
        const fullPath = `${p}/${docId}`;
        const ref = makeRef(fullPath);
        return {
          ...ref,
          collection: (sub: string) => collection(`${fullPath}/${sub}`),
        };
      },
      where: (f: string, op: string, val: any) => ({
        where: (f2: string, op2: string, val2: any) => ({
          where: (f3: string, op3: string, val3: any) => ({
            get: async () => {
              const matched: any[] = [];
              for (const [k, v] of dbStore.entries()) {
                if (k.startsWith(p) && v[f] === val && v[f2] === val2 && v[f3] >= val3) {
                  matched.push({ id: v.id, data: () => v });
                }
              }
              return { empty: matched.length === 0, docs: matched };
            },
          }),
        }),
      }),
    });

    return {
      collection,
      runTransaction: async (cb: (tx: any) => Promise<any>) => {
        const underlyingTx = {
          get: async (ref: any) => {
            if (ref.get) return ref.get();
            return { exists: dbStore.has(ref.path), data: () => dbStore.get(ref.path) };
          },
          set: (ref: any, d: any) => setDoc(ref.path, d),
          update: (ref: any, d: any) => setDoc(ref.path, { ...getDoc(ref.path), ...d }),
          delete: (ref: any) => dbStore.delete(ref.path),
        };
        const stx = new StrictTransaction(underlyingTx);
        return cb(stx);
      },
    };
  };

  beforeEach(() => {
    dbStore = new Map();
  });

  it('차량 번호 정규화: "12가 3456" 등록 후 "12가3456 " 재등록 시 409 PLATE_DUPLICATE', async () => {
    const db = createMockDb();
    const res1 = await createVehicle(db, cc, { plate_no: '12가 3456', tonnage: 1, ownership: 'OWN' }, actor);
    expect(res1.id).toBeDefined();

    await expect(
      createVehicle(db, cc, { plate_no: '12가3456 ', tonnage: 2.5, ownership: 'OWN' }, actor)
    ).rejects.toMatchObject({ status: 409, code: 'PLATE_DUPLICATE' });
  });

  it('PATCH 번호 변경 시 새 예약 생성, 본체 변경, 옛 예약 삭제가 한 트랜잭션에서 수행된다', async () => {
    const db = createMockDb();
    const created = await createVehicle(db, cc, { plate_no: '12가 3456', tonnage: 1, ownership: 'OWN' }, actor);
    expect(dbStore.has(`Companies/${cc}/VehiclePlates/12가3456`)).toBe(true);

    await updateVehicle(db, cc, created.id, { plate_no: '34나 5678' }, actor);
    expect(dbStore.has(`Companies/${cc}/VehiclePlates/12가3456`)).toBe(false);
    expect(dbStore.has(`Companies/${cc}/VehiclePlates/34나5678`)).toBe(true);
    expect(getDoc(`Companies/${cc}/Vehicles/${created.id}`)?.plate_no).toBe('34나5678');
  });

  it('오늘 이후 RELEASED 배차표가 있는 차량은 사용 중지 시 409 VEHICLE_IN_USE', async () => {
    const db = createMockDb();
    const created = await createVehicle(db, cc, { plate_no: '11가1111', tonnage: 5, ownership: 'OWN' }, actor);

    setDoc(`Companies/${cc}/DispatchSheets/ds-1`, {
      vehicle_id: created.id,
      status: 'RELEASED',
      date: '2099-12-31',
    });

    await expect(
      updateVehicle(db, cc, created.id, { is_active: false }, actor)
    ).rejects.toMatchObject({ status: 409, code: 'VEHICLE_IN_USE' });
  });

  it('HIRED(용차) 등록 시 업체명 없으면 400', async () => {
    const db = createMockDb();
    await expect(
      createVehicle(db, cc, { plate_no: '22나2222', tonnage: 1, ownership: 'HIRED' }, actor)
    ).rejects.toMatchObject({ status: 400 });
  });

  it('휴대폰 번호 변형: 010-1234-5678(통과), 01012345678(통과), 0212345678(400), +821012345678(400)', async () => {
    const db = createMockDb();
    const d1 = await createDriver(db, cc, { name: '김기사', phone: '010-1234-5678' }, actor);
    expect(getDoc(`Companies/${cc}/Drivers/${d1.id}`)?.phone).toBe('01012345678');

    const d2 = await createDriver(db, cc, { name: '이기사', phone: '01012345678' }, actor);
    expect(getDoc(`Companies/${cc}/Drivers/${d2.id}`)?.phone).toBe('01012345678');

    await expect(createDriver(db, cc, { name: '박기사', phone: '0212345678' }, actor)).rejects.toMatchObject({ status: 400 });
    await expect(createDriver(db, cc, { name: '최기사', phone: '+821012345678' }, actor)).rejects.toMatchObject({ status: 400 });
  });

  it('목록 마스킹: 11자리는 010-****-1234 형식, 10자리는 가운데 3자리 가림', () => {
    expect(maskDriverPhone('01012345678')).toBe('010-****-5678');
    expect(maskDriverPhone('01099991234')).toBe('010-****-1234');
    expect(maskDriverPhone('0111234567')).toBe('011-***-4567');
  });

  it('다른 회사 차량이나 없는 ID는 404 및 쓰기 0회', async () => {
    const db = createMockDb();
    const initialSize = dbStore.size;

    await expect(
      updateVehicle(db, 'OTHER_CC', 'non-existent', { plate_no: '99하9999' }, actor)
    ).rejects.toMatchObject({ status: 404 });
    expect(dbStore.size).toBe(initialSize);
  });

  it('기사 등록 시 user_uid가 다른 회사 직원이면 400', async () => {
    const db = createMockDb();
    setDoc('Users/user-other', { company_code: 'OTHER_CC' });

    await expect(
      createDriver(db, cc, { name: '홍길동', phone: '01012345678', user_uid: 'user-other' }, actor)
    ).rejects.toMatchObject({ status: 400 });
  });

  it('본문에 company_code 포함 시 400', async () => {
    const db = createMockDb();
    await expect(
      createVehicle(db, cc, { plate_no: '77허7777', tonnage: 1, ownership: 'OWN', company_code: cc }, actor)
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      createDriver(db, cc, { name: '정기사', phone: '01012345678', company_code: cc }, actor)
    ).rejects.toMatchObject({ status: 400 });
  });
});
