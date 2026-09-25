import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationTriggerService } from './notification-trigger.service';

const mockBatch = {
  set: vi.fn(),
  commit: vi.fn().mockResolvedValue(undefined),
};

const mockTransaction = {
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

let capturedPaths: string[] = [];
let mockUsersDocs: any[] = [];

function createMockDoc(path: string) {
  capturedPaths.push(path);
  return {
    _path: path,
    collection: (sub: string) => createMockCollection(`${path}/${sub}`),
  };
}

function createMockCollection(path: string): any {
  capturedPaths.push(path);
  return {
    _path: path,
    doc: (docId?: string) => createMockDoc(`${path}/${docId || 'auto-notif-id'}`),
    where: vi.fn().mockImplementation((field: string, op: string, val: string) => ({
      get: vi.fn().mockResolvedValue({
        forEach: (cb: (doc: any) => void) => mockUsersDocs.forEach(cb),
      }),
    })),
  };
}

const mockDb = {
  collection: (name: string) => createMockCollection(name),
  batch: vi.fn(() => mockBatch),
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => mockDb),
  FieldValue: {
    serverTimestamp: vi.fn(() => 'MOCK_SERVER_TIMESTAMP'),
  },
}));

describe('NotificationTriggerService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedPaths = [];
    mockUsersDocs = [];
  });

  it('1. recipients 2명(1명 중복) → Users/{uid}/Notifications 2건, Companies 경로 0건', async () => {
    await NotificationTriggerService.sendNotification('COMP_A', {
      title: '테스트 알림',
      message: '메시지 본문',
      type: 'INFO',
      link: '/orders/123',
      recipients: ['user-1', 'user-2', 'user-1', ''],
    });

    expect(mockBatch.set).toHaveBeenCalledTimes(2);
    expect(mockBatch.commit).toHaveBeenCalledTimes(1);

    const companiesPaths = capturedPaths.filter((p) => p.startsWith('Companies'));
    expect(companiesPaths.length).toBe(0);

    const notifPaths = capturedPaths.filter((p) => p.includes('Notifications/auto-notif-id'));
    expect(notifPaths).toEqual([
      'Users/user-1/Notifications/auto-notif-id',
      'Users/user-2/Notifications/auto-notif-id',
    ]);

    const firstCallData = mockBatch.set.mock.calls[0][1];
    expect(firstCallData).toEqual({
      title: '테스트 알림',
      message: '메시지 본문',
      body: '메시지 본문',
      type: 'INFO',
      link: '/orders/123',
      company_code: 'COMP_A',
      is_read: false,
      created_at: 'MOCK_SERVER_TIMESTAMP',
    });
    expect(firstCallData.body).toBe(firstCallData.message);
    expect(firstCallData.recipients).toBeUndefined();
  });

  it('2. recipients 없음 → master·admin 만(staff 제외)', async () => {
    mockUsersDocs = [
      { id: 'admin-1', data: () => ({ role: 'admin' }) },
      { id: 'master-1', data: () => ({ role: 'master' }) },
      { id: 'staff-1', data: () => ({ role: 'staff' }) },
    ];

    await NotificationTriggerService.sendNotification('COMP_A', {
      title: '브로드캐스트 알림',
      message: '관리자 대상',
      type: 'WARNING',
    });

    expect(mockBatch.set).toHaveBeenCalledTimes(2);
    expect(mockBatch.commit).toHaveBeenCalledTimes(1);

    const notifPaths = capturedPaths.filter((p) => p.includes('Notifications/auto-notif-id'));
    expect(notifPaths).toEqual([
      'Users/admin-1/Notifications/auto-notif-id',
      'Users/master-1/Notifications/auto-notif-id',
    ]);
  });

  it('3. 수신자 0명 → 쓰기 0', async () => {
    mockUsersDocs = [
      { id: 'staff-1', data: () => ({ role: 'staff' }) },
      { id: 'guest-1', data: () => ({ role: 'guest' }) },
    ];

    await NotificationTriggerService.sendNotification('COMP_A', {
      title: '수신자 없는 알림',
      message: '내용',
      type: 'INFO',
      recipients: [],
    });

    expect(mockBatch.set).not.toHaveBeenCalled();
    expect(mockBatch.commit).not.toHaveBeenCalled();
    expect(mockTransaction.set).not.toHaveBeenCalled();
  });

  it('4. transaction 전달 시 transaction.set 만 쓰이고 batch commit 0회', async () => {
    await NotificationTriggerService.sendNotification(
      'COMP_A',
      {
        title: '트랜잭션 알림',
        message: '내용',
        type: 'SUCCESS',
        recipients: ['user-tx-1'],
      },
      mockTransaction
    );

    expect(mockTransaction.set).toHaveBeenCalledTimes(1);
    expect(mockBatch.set).not.toHaveBeenCalled();
    expect(mockBatch.commit).not.toHaveBeenCalled();

    const notifPaths = capturedPaths.filter((p) => p.includes('Notifications/auto-notif-id'));
    expect(notifPaths).toEqual(['Users/user-tx-1/Notifications/auto-notif-id']);
  });
});
