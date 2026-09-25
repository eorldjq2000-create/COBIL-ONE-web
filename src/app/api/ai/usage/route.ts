import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { getKstMonth, AiFeatureType } from '@/lib/ai/aiUsageLog';
import { apiError } from '@/lib/apiErrorResponse';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code, role } = authResult.userData;
    const uid = authResult.uid;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 400 });
    }

    const userRole = (role || '').toLowerCase();
    const isMasterOrAdmin = userRole === 'master' || userRole === 'admin';
    const adminDb = getAdminDb();

    // 1. 현재 잔액 (없으면 사장님 결정 기본값 10000)
    const compDoc = await adminDb.collection('Companies').doc(company_code).get();
    const balance = compDoc.exists ? (compDoc.data()?.ai_token_balance ?? 10000) : 10000;

    const currentMonth = getKstMonth();
    const logsRef = adminDb.collection('Companies').doc(company_code).collection('AiUsageLogs');

    // 2. 이번 달 기능별 사용 합계
    let monthDocs: any[] = [];
    try {
      if (isMasterOrAdmin) {
        const snap = await logsRef.where('month', '==', currentMonth).get();
        monthDocs = snap.docs;
      } else {
        try {
          const snap = await logsRef.where('month', '==', currentMonth).where('uid', '==', uid).get();
          monthDocs = snap.docs;
        } catch {
          const snap = await logsRef.where('month', '==', currentMonth).get();
          monthDocs = snap.docs.filter((d: any) => d.data().uid === uid);
        }
      }
    } catch {
      const snap = await logsRef.get();
      monthDocs = snap.docs.filter((d: any) => {
        const data = d.data();
        return data.month === currentMonth && (isMasterOrAdmin || data.uid === uid);
      });
    }

    const monthlyUsageByFeature = {
      summarize: 0,
      ai_advanced: 0,
      journal_ocr: 0,
      card_ocr: 0,
      total: 0,
    };

    for (const doc of monthDocs) {
      const data = doc.data();
      const f = data.feature as AiFeatureType;
      const tokens = typeof data.tokens === 'number' ? data.tokens : 0;
      if (f && f in monthlyUsageByFeature) {
        monthlyUsageByFeature[f] += tokens;
      }
      monthlyUsageByFeature.total += tokens;
    }

    // 3. 최근 30건 조회
    let recentDocs: any[] = [];
    try {
      if (isMasterOrAdmin) {
        const snap = await logsRef.orderBy('created_at', 'desc').limit(30).get();
        recentDocs = snap.docs;
      } else {
        const snap = await logsRef.where('uid', '==', uid).get();
        recentDocs = snap.docs
          .sort((a: any, b: any) => {
            const tA = a.data().created_at?.toMillis?.() || new Date(a.data().created_at || 0).getTime();
            const tB = b.data().created_at?.toMillis?.() || new Date(b.data().created_at || 0).getTime();
            return tB - tA;
          })
          .slice(0, 30);
      }
    } catch {
      const snap = await logsRef.get();
      recentDocs = snap.docs
        .filter((d: any) => isMasterOrAdmin || d.data().uid === uid)
        .sort((a: any, b: any) => {
          const tA = a.data().created_at?.toMillis?.() || new Date(a.data().created_at || 0).getTime();
          const tB = b.data().created_at?.toMillis?.() || new Date(b.data().created_at || 0).getTime();
          return tB - tA;
        })
        .slice(0, 30);
    }

    // 4. uid -> Users 컬렉션 이름 매핑
    const uids = Array.from(new Set(recentDocs.map((d: any) => d.data().uid).filter(Boolean)));
    const userNameMap: Record<string, string> = {};
    await Promise.all(
      uids.map(async (uId) => {
        try {
          const uDoc = await adminDb.collection('Users').doc(uId).get();
          userNameMap[uId] = uDoc.exists ? (uDoc.data()?.name || uDoc.data()?.user_name || uId) : uId;
        } catch {
          userNameMap[uId] = uId;
        }
      })
    );

    const recentLogs = recentDocs.map((d: any) => {
      const data = d.data();
      const rawCreated = data.created_at;
      const createdDate = rawCreated?.toDate?.() || (rawCreated instanceof Date ? rawCreated : (rawCreated ? new Date(rawCreated) : null));
      return {
        id: d.id,
        feature: data.feature,
        tokens: data.tokens,
        uid: data.uid,
        userName: userNameMap[data.uid] || data.uid,
        created_at: createdDate ? createdDate.toISOString() : null,
        month: data.month,
        meta: data.meta || null,
      };
    });

    return NextResponse.json({
      balance,
      currentMonth,
      monthlyUsageByFeature,
      recentLogs,
      isCompanyWide: isMasterOrAdmin,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
