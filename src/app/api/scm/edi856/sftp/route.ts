import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateEdi856AsnText, Edi856AsnHeader, Edi856AsnItem } from '@/lib/scm/edi856';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';

export async function POST(req: NextRequest) {
  try {
    // 1. 사용자 인증 및 company_code 획득
    const authResult = await verifyUser(req);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status || 401 });
    }
    if (!authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json({ error: '회사 코드 정보가 없습니다.' }, { status: 401 });
    }

    const company_code = authResult.userData.company_code;
    const uid = authResult.uid;

    const adminDb = getAdminDb();

    const isMasterOrAdmin = authResult.userData.role === 'master' || authResult.userData.role === 'admin';
    let canWrite = isMasterOrAdmin;
    if (!canWrite) {
      if (authResult.userData.role === 'viewer') {
        canWrite = false;
      } else {
        try {
          const [canWh, canSales] = await Promise.all([
            checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb),
            checkWritePermission(uid, company_code, 'canWriteSales', adminDb),
          ]);
          canWrite = canWh || canSales;
        } catch {
          return NextResponse.json({ error: '권한 확인 실패' }, { status: 403 });
        }
      }
    }
    if (!canWrite) {
      return NextResponse.json({ error: 'EDI 전송 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const { orderId } = body as { orderId: string };

    if (!orderId) {
      return NextResponse.json({ error: 'orderId가 필요합니다.' }, { status: 400 });
    }

    // 2. Firestore에서 SalesOrders 및 Items 조회
    const orderRef = adminDb.doc(`Companies/${company_code}/SalesOrders/${orderId}`);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      return NextResponse.json({ error: '해당 주문을 찾을 수 없습니다.' }, { status: 404 });
    }

    const orderData = orderSnap.data();
    const itemsSnap = await orderRef.collection('Items').get();

    const items: Edi856AsnItem[] = itemsSnap.docs.map((doc, idx) => {
      const data = doc.data();
      return {
        line_number: idx + 1,
        item_code: data.item_code || data.itemId || doc.id,
        item_name: data.item_name || data.itemName || '품목',
        lot_number: data.lot_number || data.lotNo || 'LOT-DEFAULT',
        shipped_qty: data.quantity ?? data.shipped_qty ?? 1,
unit_price: data.unit_price ?? data.price ?? 0,
      };
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    const shipDate = orderData?.ship_date || orderData?.delivery_date || todayStr;

    const header: Edi856AsnHeader = {
      asn_number: orderData?.order_number || `ASN-${orderId.substring(0, 8)}`,
      ship_date: shipDate,
      carrier_code: orderData?.carrier_code || 'COBIL-LOGIS',
      tracking_number: orderData?.tracking_number || orderData?.invoice_no || `TRK-${orderId.substring(0, 8)}`,
      sender_code: company_code,
      receiver_code: orderData?.client_code || orderData?.client_id || 'BUYER',
    };

    // 3. EDI 856 텍스트 생성
    const ediText = generateEdi856AsnText(header, items);

    // 4. 관리자 토글 및 SFTP/전송 정보 확인 (system_config/global_apis)
    const configSnap = await adminDb.doc('system_config/global_apis').get();
    const configData = configSnap.data();

    const sftpEnabled = Boolean(configData?.edi856_sftp_enabled);
    const sftpEndpointUrl = (configData?.edi856_sftp_endpoint_url as string) || (configData?.edi856_webhook_url as string) || '';

    // 자동 전송 모드 (외부 SFTP 릴레이 또는 Webhook 엔드포인트가 등록되어 있고 활성화된 경우)
    if (sftpEnabled && sftpEndpointUrl) {
      try {
        const relayRes = await fetchWithTimeout(sftpEndpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Company-Code': company_code,
          },
          body: JSON.stringify({
            asn_number: header.asn_number,
            filename: `EDI856_ASN_${header.asn_number}.edi`,
            ediText,
            header,
            items,
          }),
        }, 10000);

        if (!relayRes.ok) {
          const errText = await relayRes.text().catch(() => 'Relay error');
          throw new Error(`SFTP 릴레이 서버 응답 오류 (${relayRes.status}): ${errText}`);
        }

        return NextResponse.json({
          success: true,
          mode: 'auto',
          message: `ASN #${header.asn_number} EDI 856 SFTP 릴레이 전송 완료`,
          ediText,
        });
      } catch (sendErr: any) {
        console.error('[EDI 856 SFTP Relay Error]', sendErr);
        return NextResponse.json(
          {
            success: false,
            error: `EDI 856 SFTP 자동 전송 실패: ${sendErr?.message || '전송 오류'}`,
            ediText,
          },
          { status: 502 }
        );
      }
    }

    // 기본/수동 모드: EDI 856 텍스트 반환 (클라이언트 다운로드)
    return NextResponse.json({
      success: true,
      mode: 'manual',
      message: '수동 모드: EDI 856 ASN 텍스트 생성 완료',
      ediText,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
