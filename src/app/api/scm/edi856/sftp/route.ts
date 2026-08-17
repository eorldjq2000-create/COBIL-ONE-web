import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateEdi856AsnText, Edi856AsnHeader, Edi856AsnItem } from '@/lib/scm/edi856';

export async function POST(req: NextRequest) {
  try {
    // 1. 사용자 인증 및 company_code 획득
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드 정보가 없습니다.' }, { status: 401 });
    }

    const body = await req.json();
    const { orderId } = body as { orderId: string };

    if (!orderId) {
      return NextResponse.json({ error: 'orderId가 필요합니다.' }, { status: 400 });
    }

    // 2. Firestore에서 SalesOrders 및 Items 조회
    const adminDb = getAdminDb();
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

    // 4. 관리자 토글 및 SFTP 정보 확인 (system_config/global_apis)
    const configSnap = await adminDb.doc('system_config/global_apis').get();
    const configData = configSnap.data();

    const sftpEnabled = Boolean(configData?.edi856_sftp_enabled);

    // 수동 모드 (sftpEnabled가 false 또는 미설정일 때)
    if (!sftpEnabled) {
      return NextResponse.json({
        success: true,
        mode: 'manual',
        message: '수동 모드: EDI 856 ASN 텍스트 생성 완료',
        ediText,
      });
    }

    // 자동 모드 (sftpEnabled가 true일 때)
    const sftpHost = (configData?.edi856_sftp_host as string) || '';
    const sftpPort = Number(configData?.edi856_sftp_port) || 22;
    const sftpUsername = (configData?.edi856_sftp_username as string) || '';
    const sftpPassword = (configData?.edi856_sftp_password_encrypted as string) || (configData?.edi856_sftp_password as string) || '';

    let isSuccess = false;
    let lastError = '';

    const SftpClient = (await import('ssh2-sftp-client')).default;
    const sftp = new SftpClient();

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await sftp.connect({
          host: sftpHost,
          port: sftpPort,
          username: sftpUsername,
          password: sftpPassword,
        });

        const remoteFilePath = `/upload/EDI856_ASN_${header.asn_number}.edi`;
        const buffer = Buffer.from(ediText, 'utf-8');
        await sftp.put(buffer, remoteFilePath);
        await sftp.end();

        isSuccess = true;
        break;
      } catch (retryErr: any) {
        lastError = retryErr.message || 'SFTP 전송 실패';
        console.warn(`[EDI 856 SFTP Retry #${attempt}] ${lastError}`);
        try {
          await sftp.end();
        } catch (closeErr) {
          console.warn('[EDI 856 SFTP End Warning]', closeErr);
        }
        await new Promise((res) => setTimeout(res, 1000));
      }
    }

    if (!isSuccess) {
      return NextResponse.json(
        {
          success: false,
          error: `EDI 856 SFTP 전송 3회 시도 실패: ${lastError}`,
          ediText,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      mode: 'auto',
      message: `ASN #${header.asn_number} EDI 856 SFTP 전송 완료`,
      ediText,
    });
  } catch (error: any) {
    console.error('[EDI 856 Route Exception]', error);
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
