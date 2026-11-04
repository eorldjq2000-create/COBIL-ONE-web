import { toast } from 'sonner';
import { logAdminAction } from '@/lib/auditLogger';

export interface AdminMember {
  id: string;
  email?: string;
  user_name?: string;
  role?: string;
  joined_at?: { seconds: number; nanoseconds?: number };
  created_at?: { seconds: number; nanoseconds?: number };
  last_login?: { seconds: number; nanoseconds?: number };
}

export async function demoteAdminMember(user: AdminMember, currentUser: any): Promise<boolean> {
  if (user.email === 'eorldjq2000@gmail.com') {
    toast.error('최고 관리자는 강등할 수 없습니다.');
    return false;
  }

  if (!confirm(`정말로 [${user.user_name || user.email}] 계정을 관리자 팀에서 제외(강등) 하시겠습니까?\n해당 계정은 일반 유저로 변경됩니다.`)) return false;

  try {
    const token = await currentUser?.getIdToken();
    if (!token) {
      toast.error('인증 토큰을 찾을 수 없습니다.');
      return false;
    }

    const response = await fetch('/api/admin/user-role', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        targetUid: user.id,
        promote: false,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || '권한 변경 실패');
    }

    await logAdminAction('DEMOTE_ADMIN', user.id, `${user.email} 계정을 관리자 팀원에서 제외함`);
    toast.success(`${user.user_name || user.email} 계정이 관리자 팀에서 제외되었습니다.`);
    return true;
  } catch (error: any) {
    console.error('Failed to demote admin', error);
    toast.error(error.message || '권한 변경 중 오류가 발생했습니다.');
    return false;
  }
}

export async function resetAdminMfa(user: AdminMember, currentUser: any): Promise<boolean> {
  if (user.email === 'eorldjq2000@gmail.com') {
    toast.error('최고 관리자 본인의 2차인증은 초기화할 수 없습니다.');
    return false;
  }

  if (!confirm(`정말로 [${user.user_name || user.email}] 계정의 2차인증을 초기화하시겠습니까?\n해당 관리자는 다음 로그인 시 2차인증을 다시 등록해야 합니다.`)) return false;

  try {
    const token = await currentUser?.getIdToken();
    if (!token) {
      toast.error('인증 토큰을 찾을 수 없습니다.');
      return false;
    }

    const response = await fetch('/api/admin/mfa/reset', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ targetUid: user.id }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || '2차인증 초기화 실패');
    }

    toast.success(`${user.user_name || user.email} 계정의 2차인증이 초기화되었습니다.`);
    return true;
  } catch (error: any) {
    console.error('Failed to reset MFA', error);
    toast.error(error.message || '2차인증 초기화 중 오류가 발생했습니다.');
    return false;
  }
}
