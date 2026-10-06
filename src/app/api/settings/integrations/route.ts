import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { buildIntegrationRows } from '@/lib/integrations/integrationStatus';
import { isCodefCardEnabledFor } from '@/lib/codef/codefConfig';
import { getConnectionDoc } from '@/lib/codef/codefConnectionStore';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { userData } = authResult;
    const role = userData.role;
    const isManager = role === 'master' || role === 'admin' || userData.canManageSettings === true;

    if (!isManager) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const cc = userData.company_code;
    const adminDb = getAdminDb();

    // 1. global tracking_enabled & key
    const globalSnap = await adminDb.doc('system_config/global_apis').get();
    const globalData = globalSnap.exists ? globalSnap.data() : null;
    const trackingConfigured = Boolean(
      globalData?.tracking_enabled && globalData?.tracking_api_key?.trim()
    );

    // 2. tenant carrier_apis
    const apisSnap = await adminDb.doc(`Companies/${cc}/Settings/APIs`).get();
    const apisData = apisSnap.exists ? apisSnap.data() : null;
    const dhlKey = Boolean(apisData?.carrier_apis?.dhl?.api_key?.trim());
    const fedexKey = Boolean(apisData?.carrier_apis?.fedex?.api_key?.trim());

    // 3. CODEF card
    const codefCardEnabled = await isCodefCardEnabledFor(cc, adminDb);
    const connDoc = await getConnectionDoc(cc, adminDb);
    const codefCardConnected = Boolean(connDoc?.connected_id_enc?.trim());

    // 4. VatApiConfig
    const vatSnap = await adminDb.doc(`Companies/${cc}/Settings/VatApiConfig`).get();
    const vatData = vatSnap.exists ? vatSnap.data() : null;
    const vatProvider = vatData?.provider || null;

    // 5. env backup bucket
    const backupBucketConfigured = Boolean(process.env.FIRESTORE_BACKUP_BUCKET?.trim());

    const rows = buildIntegrationRows({
      trackingConfigured,
      dhlKey,
      fedexKey,
      codefCardEnabled,
      codefCardConnected,
      vatProvider,
      backupBucketConfigured,
    });

    return NextResponse.json({ rows });
  } catch (error) {
    return apiError(error, '연동 센터 상태 조회 중 오류가 발생했습니다.');
  }
}
