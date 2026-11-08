'use client';

export interface ActiveUserPresence {
  uid: string; userName: string; userEmail: string; editingTarget?: string; lastActive: number;
}

export function useRealtimePresence(_docId: string, _currentUser: unknown) {
  // v2에는 접속자 및 편집 잠금 자원이 없다. 잠금 확인 성공으로 해석하지 않는다.
  return {
    activeUsers: [] as ActiveUserPresence[], otherEditors: [] as ActiveUserPresence[],
    isLockedByOthers: false, available: false,
  };
}
