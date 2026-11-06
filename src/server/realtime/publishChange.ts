export interface ChangeSignal {
  topic: string;
  companyId: string;
  branchId?: string | null;
  entity: string;
  id: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  payload?: Record<string, unknown>;
}

/**
 * 기본 변경 신호 인터페이스: 기본 구현은 아무것도 하지 않음 (No-op)
 */
export async function publishChange(_signal: ChangeSignal): Promise<void> {
  // 기본 구현은 아무것도 안 함
}

/**
 * Supabase Broadcast 구현: 함수 선언만 두고 실제 호출하지 않음
 */
export async function publishSupabaseBroadcast(_signal: ChangeSignal): Promise<void> {
  // Supabase Broadcast 구현 (현재 미사용)
}
