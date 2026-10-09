import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';
import { validatePortalPathId } from '@/lib/portal/portalQuery';
import { toPortalDeliveryNoteView } from '@/lib/portal/portalDocViews';
import { writePortalAccessLog } from '@/lib/portal/portalAccessLog';

function denyForbidden(): NextResponse {
  return NextResponse.json(
    { error: 'PORTAL_FORBIDDEN', code: 'PORTAL_FORBIDDEN' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  const auth = await requirePortalUser(req, { allowQuery: [] });
  if (!auth.ok) return portalDenyResponse(auth);

  const resolvedParams = await context.params;
  const id = resolvedParams?.id;

  if (!validatePortalPathId(id)) {
    return denyForbidden();
  }

  try {
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(auth.user.company_code);
    const shipmentDoc = await companyRef.collection('Shipments').doc(id).get();

    if (!shipmentDoc.exists) {
      return denyForbidden();
    }

    const shipmentData = shipmentDoc.data() || {};
    if (shipmentData.client_id !== auth.user.client_id) {
      return denyForbidden();
    }

    try {
      await writePortalAccessLog(
        adminDb,
        auth.user.company_code,
        {
          portal_uid: auth.user.uid,
          client_id: auth.user.client_id,
          action: 'DOWNLOAD_DELIVERY_NOTE',
          ref_id: id,
        },
        req
      );
    } catch {
      return NextResponse.json(
        { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const companyDoc = await companyRef.get();
    const sellerProfile = companyDoc.data()?.document_profile || {};

    const deliveryNote = toPortalDeliveryNoteView({
      shipment: { id: shipmentDoc.id, ...shipmentData },
      sellerProfile,
      client: {
        client_id: auth.user.client_id,
        client_name: auth.user.client_name,
      },
    });

    return NextResponse.json(deliveryNote, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
