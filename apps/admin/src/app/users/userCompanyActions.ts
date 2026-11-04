import { db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { logAdminAction } from '@/lib/auditLogger';
import { toast } from 'sonner';

export async function handleAssignCompany(
  user: any,
  handleUpdateUser: (id: string, data: any) => Promise<void>
) {
  const code = window.prompt(`[${user.user_name || '이름 없음'}] 회원을 편입시킬 '회사 식별 코드'를 입력하세요:`);
  if (!code) return;
  try {
    const companyRef = doc(db, 'Companies', code);
    const companySnap = await getDoc(companyRef);
    
    if (!companySnap.exists()) {
      toast.error('존재하지 않는 회사 코드입니다.');
      return;
    }
    
    const companyData = companySnap.data();
    const maxStaff = companyData.maxStaff || 1;
    const usersQuery = query(collection(db, "Users"), where("company_code", "==", companySnap.id));
    const usersSnap = await getDocs(usersQuery);
    
    if (usersSnap.size >= maxStaff) {
      toast.error(`해당 기업은 직원 수 한도(${maxStaff}명)에 도달하여 더 이상 편입시킬 수 없습니다.`);
      return;
    }
    
    if (confirm(`정말로 이 회원을 [${companyData.company_name}] 기업의 소속 직원으로 편입시키시겠습니까?`)) {
      await handleUpdateUser(user.id, {
        company_code: companySnap.id,
        company_name: companyData.company_name,
        role: "staff",
        planType: null,
        permission_level: 1,
        rank: "사원"
      });
      await logAdminAction('ASSIGN_COMPANY', user.id, `${user.email} 회원을 ${companyData.company_name} 소속으로 편입`);
    }
  } catch (err) {
    console.error('Failed to assign company', err);
    toast.error('기업 소속 처리에 실패했습니다.');
  }
}

export async function handleCreateCompanyForUser(
  user: any,
  getIdToken: () => Promise<string | undefined>
) {
  const companyName = window.prompt(`[${user.user_name || '이름 없음'}] 회원에게 개설해줄 '새로운 회사 이름'을 입력하세요:`);
  if (!companyName) return;

  try {
    if (!confirm(`정말로 이 회원에게 [${companyName}] 회사를 개설하고 대표(CEO)로 승격시키시겠습니까?`)) return;

    const company_code = Math.random().toString(36).substring(2, 10).toUpperCase();
    const token = await getIdToken();
    const response = await fetch('/api/admin/create-company', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        'userId': user.id,
        'userEmail': user.email,
        'companyName': companyName,
        'companyCode': company_code
      })
    });

    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.error || 'Failed to create company');
    }

    await logAdminAction('CREATE_COMPANY_FOR_USER', user.id, `${user.email} 회원에게 ${companyName}(${company_code}) 회사 개설 및 대표 승격`);
    toast.success(`성공적으로 [${companyName}] 회사가 개설되었습니다.`);
  } catch (err) {
    console.error('Failed to create company', err);
    toast.error('회사 개설에 실패했습니다.');
  }
}

export async function handleToggleAdminRole(
  user: any,
  getIdToken: () => Promise<string | undefined>
) {
  const isAdmin = user.role === 'admin';
  const action = isAdmin ? '관리자 팀원에서 제외' : '관리자 팀원으로 임명';
  if (!confirm(`이 계정을 ${action} 하시겠습니까?`)) return;

  try {
    const token = await getIdToken();
    if (!token) {
      toast.error('인증 토큰을 찾을 수 없습니다.');
      return;
    }

    const response = await fetch('/api/admin/user-role', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        targetUid: user.id,
        promote: !isAdmin,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || '권한 변경 실패');
    }

    await logAdminAction(isAdmin ? 'DEMOTE_ADMIN' : 'PROMOTE_ADMIN', user.id, `${user.email} 계정을 ${action} 처리함`);
    toast.success(`성공적으로 ${action} 처리되었습니다.`);
  } catch (e: any) {
    console.error('Failed to change user role', e);
    toast.error(e.message || '권한 변경 중 오류가 발생했습니다.');
  }
}

export async function handleToggleBlock(
  user: any,
  handleUpdateUser: (id: string, data: any) => Promise<void>
) {
  const isBlocked = user.is_blocked;
  const action = isBlocked ? '정지 해제' : '정지';
  if (!confirm(`이 계정을 ${action} 하시겠습니까?`)) return;

  await handleUpdateUser(user.id, { is_blocked: !isBlocked });
  await logAdminAction(isBlocked ? 'UNBAN_USER' : 'BAN_USER', user.id, `${user.email} 계정을 ${action} 처리함`);
}
