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

    const idempotencyKey = req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return NextResponse.json({ error: 'Idempotency-Key header is required' }, { status: 400 });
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
    const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
    const journalId = uuidv4();
    let objectKey = '';

    const idempotencyDoc = await idempotencyRef.get();
    if (idempotencyDoc.exists) {
      return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
    }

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
      
      // 스토리지 업로드 성공 시 100코인 트랜잭션 차감 및 멱등성 락 설정
      await adminDb.runTransaction(async (t) => {
        const currentCompanyDoc = await t.get(companyRef);
        const currentCoins = currentCompanyDoc.data()?.ai_token_balance ?? 0;
        if (currentCoins < 100) throw new Error('Insufficient coins during transaction');

        const currentIdem = await t.get(idempotencyRef);
        if (currentIdem.exists) throw new Error('Duplicate request detected during transaction');

        t.update(companyRef, { ai_token_balance: FieldValue.increment(-100) });
        
        const expireAt = new Date();
        expireAt.setDate(expireAt.getDate() + 1);
        t.set(idempotencyRef, {
          created_at: FieldValue.serverTimestamp(),
          expireAt: expireAt,
          companyCode: companyCode
        });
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
    if (error.message === 'Insufficient coins during transaction') {
       return NextResponse.json({ error: '영수증 원본 보관을 위한 잔여 코인(100코인)이 부족합니다.' }, { status: 402 });
    }
    if (error.message === 'Duplicate request detected during transaction') {
       return NextResponse.json({ error: 'Duplicate request detected' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
