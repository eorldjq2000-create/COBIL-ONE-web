import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';

// POST: 폴더 생성
export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;
  // 폴더 생성은 canManageWarehouse 필수 — 매트릭스 기반 서버 검증
  const adminDbCheck = getAdminDb();
  const canWrite = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDbCheck);
  if (!canWrite) {
    return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
  }
  try {
    const { listId, folder_name, folder_type } = await request.json();

    if (!listId || !folder_name?.trim()) {
      return NextResponse.json({ error: '창고 ID와 폴더명이 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const folderRef = adminDb
      .collection('Companies').doc(company_code)
      .collection('Lists').doc(listId)
      .collection('Folders').doc();

    await folderRef.set({
      list_id: listId,
      folder_name: folder_name.trim(),
      folder_type: folder_type || 'GENERAL',
      created_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true, id: folderRef.id, message: '폴더가 추가되었습니다.' });
  } catch (error: any) {
    console.error('[API /api/inventory/folders POST Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

// PUT: 폴더 이름 변경
export async function PUT(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;
  // 폴더 이름 변경은 canManageWarehouse 필수
  const adminDbCheck2 = getAdminDb();
  const canWrite2 = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDbCheck2);
  if (!canWrite2) {
    return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
  }
  try {
    const { listId, folderId, folder_name } = await request.json();

    if (!listId || !folderId || !folder_name?.trim()) {
      return NextResponse.json({ error: '창고 ID, 폴더 ID, 새 폴더명이 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const folderRef = adminDb
      .collection('Companies').doc(company_code)
      .collection('Lists').doc(listId)
      .collection('Folders').doc(folderId);

    await folderRef.update({
      folder_name: folder_name.trim(),
      updated_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true, message: '폴더 이름이 변경되었습니다.' });
  } catch (error: any) {
    console.error('[API /api/inventory/folders PUT Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

// DELETE: 폴더 삭제 (품목 처리 옵션 포함)
export async function DELETE(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;
  // 폴더 삭제는 canManageWarehouse 필수
  const adminDbCheck3 = getAdminDb();
  const canWrite3 = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDbCheck3);
  if (!canWrite3) {
    return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
  }
  try {
    const { listId, folderId, deleteOption } = await request.json();

    if (!listId || !folderId) {
      return NextResponse.json({ error: '창고 ID와 폴더 ID가 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const itemsRef = companyRef.collection('Lists').doc(listId).collection('Items');

    // 해당 폴더의 품목 조회
    const itemsSnap = await itemsRef.where('folder_id', '==', folderId).get();

    // 배치로 품목 처리 (삭제 또는 unassigned 이동)
    const CHUNK_SIZE = 450;
    const docs = itemsSnap.docs;
    for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
      const chunk = docs.slice(i, i + CHUNK_SIZE);
      const batch = adminDb.batch();
      chunk.forEach((docSnap) => {
        if (deleteOption === 'DELETE_ITEMS') {
          batch.delete(docSnap.ref);
        } else {
          // KEEP_ITEMS: unassigned 폴더로 이동
          batch.update(docSnap.ref, {
            folder_id: 'unassigned',
            updated_at: FieldValue.serverTimestamp()
          });
        }
      });
      await batch.commit();
    }

    // 폴더 문서 삭제
    const folderRef = companyRef.collection('Lists').doc(listId).collection('Folders').doc(folderId);
    await folderRef.delete();

    return NextResponse.json({ success: true, message: '폴더가 삭제되었습니다.' });
  } catch (error: any) {
    console.error('[API /api/inventory/folders DELETE Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
