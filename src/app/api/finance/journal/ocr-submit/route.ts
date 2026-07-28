import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { r2Client } from '@/lib/r2';
import { v4 as uuidv4 } from 'uuid';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];
    const decoded = await verifyFirebaseIdToken(token, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'cobilone');
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const companyCode = formData.get('companyCode') as string;
    const journalDataStr = formData.get('journalData') as string;

    if (!companyCode || !journalDataStr) {
      return NextResponse.json({ error: 'Missing companyCode or journalData' }, { status: 400 });
    }

    const journalData = JSON.parse(journalDataStr);
    const adminDb = getAdminDb();
    
    // [Phase 13.0] 원본 6개월 보관 요금(100코인) 차감 및 잔고 체크
    const companyRef = adminDb.collection('Companies').doc(companyCode);
    const journalId = uuidv4();
    let objectKey = '';

    // Upload to R2 if file exists
    if (file) {
      // 파일이 존재하면(원본 보관 옵션 B 선택 시) 100코인이 요구됨
      const companyDoc = await companyRef.get();
      if (!companyDoc.exists) {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      }
      const companyCoins = companyDoc.data()?.ai_token_balance ?? 0;
      if (companyCoins < 100) {
        return NextResponse.json({ error: '영수증 원본 보관을 위한 잔여 코인(100코인)이 부족합니다.' }, { status: 402 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      objectKey = `${companyCode}/receipts/${yyyy}/${mm}/${journalId}.jpg`;

      let s3Retries = 3;
      while (s3Retries > 0) {
        try {
          await r2Client.send(new PutObjectCommand({
            Bucket: process.env.R2_BUCKET_NAME || 'cobil-receipts',
            Key: objectKey,
            Body: buffer,
            ContentLength: buffer.length,
            ContentType: file.type || 'image/jpeg'
          }));
          break;
        } catch (uploadError: any) {
          s3Retries--;
          if (s3Retries === 0) throw new Error(`R2 Upload failed after retries: ${uploadError.message}`);
          await new Promise(r => setTimeout(r, 1000));
        }
      }
      
      // 스토리지 업로드 성공 시 100코인 즉각 차감
      await companyRef.update({
        ai_token_balance: FieldValue.increment(-100)
      });
    }

    // Save to Firestore
    const newEntryRef = companyRef.collection('JournalEntries').doc(journalId);
    
    // Check user data for creator_name
    const userDoc = await adminDb.collection('Users').doc(decoded.uid).get();
    const userData = userDoc.data() || {};

    await newEntryRef.set({
      id: journalId,
      ...journalData,
      r2_object_key: objectKey || null,
      created_at: FieldValue.serverTimestamp(),
      created_by: decoded.uid,
      creator_name: userData.name || userData.user_name || '관리자'
    });

    return NextResponse.json({ success: true, id: journalId });
  } catch (error: any) {
    console.error('OCR Submit Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
