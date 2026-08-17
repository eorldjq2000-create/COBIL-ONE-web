import { adminDb } from '@/lib/firebaseAdmin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { NextResponse } from 'next/server';
import { UserPermissions, AppUser } from '@/contexts/AuthContext';
import { hasPermission } from './permissions';

export async function withApiAuth(
  req: Request, 
  requiredPermission?: keyof UserPermissions
) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return { authorized: false, error: NextResponse.json({ error: 'Unauthorized: Missing token' }, { status: 401 }) };
    }

    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error("Project ID missing");
    const decodedToken = await verifyFirebaseIdToken(token, projectId);

    // [Idempotency Check] 5분 논리적 대조 방어 (오프라인 큐 예외 처리)
    const idempotencyKey = req.headers.get('Idempotency-Key');
    const isOfflineSync = req.headers.get('X-Offline-Sync') === 'true';

    if (idempotencyKey) {
      const idempRef = adminDb.collection('System_DLQ').doc('IdempotencyLog').collection('Keys').doc(idempotencyKey);
      const idempDoc = await idempRef.get();
      const now = Date.now();
      
      if (idempDoc.exists) {
        const data = idempDoc.data();
        const created_at = data?.created_at?.toMillis ? data.created_at.toMillis() : (data?.created_at || 0);
        
        // 🚀 [Phase 5] 오프라인 큐는 며칠 뒤에 올라올 수 있으므로 5분 제한 무시 (무기한 멱등성 보장)
        const isBypassed = isOfflineSync || (now - created_at < 300000); // 300,000ms = 5분
        
        if (isBypassed) {
          console.warn(`[Idempotency] Duplicate request bypassed: ${idempotencyKey} (Offline: ${isOfflineSync})`);
          return { 
            authorized: false, 
            error: NextResponse.json({ 
              bypassed: true, 
              message: 'Already processed',
              // 원본 페이로드가 저장되어 있다면 함께 반환 (프론트 라우팅 보호용)
              recordId: data.recordId || data.journalEntryId || undefined,
              journalEntryId: data.journalEntryId || undefined
            }, { status: 200 }) 
          };
        }
      }
      
      // 해당 키를 즉시 기록 (Race condition 최소화를 위해 바로 기록)
      // Firestore TTL 정책을 설정해두면 나중에 백그라운드에서 자동 삭제됨
      await idempRef.set({
        created_at: now,
        uid: decodedToken.uid,
        path: req.url
      });
    }

    // If no specific permission required, just return decoded token
    if (!requiredPermission) {
      return { authorized: true, decodedToken };
    }

    // 1. Try to use Custom Claims directly to save DB read
    if (decodedToken.custom_permissions !== undefined) {
      // Mock an AppUser object using the token data
      const tokenUser = {
        role: decodedToken.role,
        custom_permissions: decodedToken.custom_permissions,
        permission_level: decodedToken.permission_level,
        rank: decodedToken.rank
      } as Partial<AppUser>;

      if (hasPermission(tokenUser as AppUser, requiredPermission)) {
        return { authorized: true, decodedToken };
      }
    }

    // 2. Fallback: Fetch user doc from DB if custom claims are not set or permission denied initially
    const userDoc = await adminDb.collection('Users').doc(decodedToken.uid).get();
    if (!userDoc.exists) {
      return { authorized: false, error: NextResponse.json({ error: 'Forbidden: User profile not found' }, { status: 403 }) };
    }

    const rawData = userDoc.data();
    if (!rawData || typeof rawData !== 'object') {
      return { authorized: false, error: NextResponse.json({ error: 'Forbidden: Invalid user document' }, { status: 403 }) };
    }

    const userData: AppUser = {
      uid: userDoc.id,
      email: rawData.email || '',
      company_code: rawData.company_code || '',
      role: rawData.role || 'staff',
      rank: rawData.rank || '',
      custom_permissions: rawData.custom_permissions || {},
      permission_level: rawData.permission_level,
      ...rawData,
    } as AppUser;
    
    if (hasPermission(userData, requiredPermission)) {
      return { authorized: true, decodedToken, userData };
    }

    return { authorized: false, error: NextResponse.json({ error: 'Forbidden: Insufficient permissions' }, { status: 403 }) };

  } catch (error) {
    console.error('API Auth Verification Error:', error);
    return { authorized: false, error: NextResponse.json({ error: 'Unauthorized: Invalid token' }, { status: 401 }) };
  }
}
