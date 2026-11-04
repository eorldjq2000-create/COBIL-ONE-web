import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { buildIntegrationRows } from '@/lib/integrations/integrationStatus';
import { isCodefCardEnabledFor } from '@/lib/codef/codefConfig';
import { getConnectionDoc } from '@/lib/codef/codefConnectionStore';
import { isIntegrationEnabled, isPaidPlan } from '@/lib/integrations/integrationPolicy';
import { isWebhookKeyConfigured } from '@/lib/webhooks/webhookCrypto';
import { toEpochMs } from '@/lib/subscription/trialRule';
import { isAuditManager } from '@/utils/permissions/auditManager';
import { resolveTrackingProvider, countApprovedContracts } from '@/lib/integrations/parcelStatusInput';
import { ALLOWED_CARRIER_CODES } from '@/lib/logistics/parcel/contractInput';
import { taxProviderMode } from '@/lib/finance/taxInvoice/issueFlow/providerGate.server';

async function getDoc(db: any, path: string) {
  if (typeof db.doc === 'function') {
    return await db.doc(path).get();
  }
  const [col, docId] = path.split('/');
  return await db.collection(col).doc(docId).get();
}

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
    if (!isAuditManager(userData)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const cc = userData.company_code;
    const adminDb = getAdminDb();

    // 1. global tracking_enabled & key
    const globalSnap = await getDoc(adminDb, 'system_config/global_apis');
    const globalData = globalSnap.exists ? globalSnap.data() : null;
    const trackingProvider = resolveTrackingProvider(globalData);
    const trackingConfigured = trackingProvider !== null;

    const contractSnaps = await Promise.all(
      ALLOWED_CARRIER_CODES.map((code) => getDoc(adminDb, `Companies/${cc}/CarrierContracts/${code}`))
    );
    const approvedContracts = countApprovedContracts(
      contractSnaps.map((s) => (s.exists ? s.data() : null))
    );

    // 2. tenant carrier_apis
    const apisSnap = await getDoc(adminDb, `Companies/${cc}/Settings/APIs`);
    const apisData = apisSnap.exists ? apisSnap.data() : null;
    const dhlKey = Boolean(apisData?.carrier_apis?.dhl?.api_key?.trim());
    const fedexKey = Boolean(apisData?.carrier_apis?.fedex?.api_key?.trim());

    // 3. CODEF card & Bank
    const codefCardEnabled = await isCodefCardEnabledFor(cc, adminDb);
    const connDoc = await getConnectionDoc(cc, adminDb);
    const codefCardConnected = Boolean(connDoc?.connected_id_enc?.trim());
    const bankAccounts = (connDoc?.accounts || []).filter((a: any) => a.kind === 'BANK');
    const bankAccountCount = bankAccounts.length;
    const bankConnected = bankAccountCount >= 1;

    // 4. VatApiConfig & Hometax
    const vatSnap = await getDoc(adminDb, `Companies/${cc}/Settings/VatApiConfig`);
    const vatData = vatSnap.exists ? vatSnap.data() : null;
    const vatProvider = vatData?.provider || null;
    const taxInvoiceProvider = typeof adminDb.collection === 'function' ? await taxProviderMode(adminDb) : null;
    const popbillConfigured = Boolean(globalData?.popbill_id && globalData?.popbill_auth_key_enc);
    const hometaxConfigured = popbillConfigured || vatProvider === 'POPBILL_HOMETAX';
    const hometaxCertRegistered = Boolean(vatData?.hometax_cert_registered ?? hometaxConfigured);
    const hometaxConnected = hometaxConfigured && hometaxCertRegistered;

    // 5. env backup bucket
    const backupBucketConfigured = Boolean(process.env.FIRESTORE_BACKUP_BUCKET?.trim());

    // 6. Kill switches (cached)
    const [publicApiEnabled, webhookEnabled] = await Promise.all([
      isIntegrationEnabled('public_api', adminDb),
      isIntegrationEnabled('customer_webhook', adminDb),
    ]);

    // 7. Company doc 1 read -> planPaid
    const compSnap = await getDoc(adminDb, `Companies/${cc}`);
    const compData = compSnap?.exists ? compSnap.data() : null;
    const planPaid = isPaidPlan(compData, Date.now());
    const bankAutoEnabled = Boolean(compData?.activeModules?.addon_bank?.status === 'ACTIVE' || compData?.bank_auto_enabled === true);

    // 8. WebhookConfigs doc 1 read
    const webhookConfigSnap = await getDoc(adminDb, `WebhookConfigs/${cc}`);
    const webhookConfigData = webhookConfigSnap?.exists ? webhookConfigSnap.data() : null;
    const epMap = (webhookConfigData?.endpoints && typeof webhookConfigData.endpoints === 'object') ? webhookConfigData.endpoints : {};
    let activeEndpoints = 0;
    let webhookFailing = false;
    for (const ep of Object.values(epMap) as any[]) {
      if (ep && ep.status !== 'DISABLED') activeEndpoints++;
      if (Boolean(ep?.failing_since) || ep?.disabled_reason === 'AUTO_FAILING') webhookFailing = true;
    }
    const webhookKeyConfigured = isWebhookKeyConfigured();

    // 9. PublicApiKeys query 1 read
    let activeApiKeys = 0;
    if (typeof adminDb.collection === 'function') {
      const keysSnap = await adminDb.collection('PublicApiKeys').where('company_code', '==', cc).get();
      const nowMs = Date.now();
      for (const kDoc of keysSnap?.docs || []) {
        const kd: any = kDoc.data();
        if (kd?.revoked === true) continue;
        const exp = toEpochMs(kd?.expires_at ?? kd?.expiresAt);
        if (exp !== null && exp <= nowMs) continue;
        activeApiKeys++;
      }
    }

    // 10. EDI relay
    const ediRelayEnabled = Boolean(globalData?.edi_relay_enabled);
    let ediSftpPartners = 0;
    if (typeof adminDb.collection === 'function') {
      try {
        const pSnap = await adminDb.collection('Companies').doc(cc).collection('EdiPartners').get();
        for (const pDoc of pSnap?.docs || []) {
          const pd: any = pDoc.data();
          if (!pd?.archived_at && pd?.transport === 'SFTP' && pd?.status !== 'PAUSED') ediSftpPartners++;
        }
      } catch { ediSftpPartners = 0; }
    }

    const rows = buildIntegrationRows({
      trackingConfigured, dhlKey, fedexKey, codefCardEnabled, codefCardConnected, vatProvider,
      taxInvoiceProvider, backupBucketConfigured, publicApiEnabled, webhookEnabled, planPaid,
      activeApiKeys, activeEndpoints, webhookFailing, webhookKeyConfigured, ediRelayEnabled,
      ediSftpPartners, parcel: { trackingProvider, approvedContracts },
      bankAutoEnabled, bankConnected, bankAccountCount,
      hometaxConnected, hometaxConfigured, hometaxCertRegistered,
    });

    return NextResponse.json({ rows });
  } catch (error) {
    return apiError(error, '연동 센터 상태 조회 중 오류가 발생했습니다.');
  }
}
