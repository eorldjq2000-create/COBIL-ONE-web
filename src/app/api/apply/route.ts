import { NextResponse } from 'next/server';
import { adminDb, adminStorage } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const companyCode = formData.get('companyCode') as string;
    const jobId = formData.get('jobId') as string;
    const name = formData.get('name') as string;
    const email = formData.get('email') as string;
    const phone = formData.get('phone') as string;
    const talentPoolConsent = formData.get('talentPoolConsent') === 'true';
    const customAnswersStr = formData.get('customAnswers') as string;
    const resumeFile = formData.get('resume') as File | null;

    if (!companyCode || !jobId || !name || !email) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    let customAnswers = {};
    if (customAnswersStr) {
      try {
        customAnswers = JSON.parse(customAnswersStr);
      } catch (e) {
        console.warn('Failed to parse custom answers', e);
      }
    }

    const candidateRef = adminDb.collection('Companies').doc(companyCode).collection('JobPostings').doc(jobId).collection('Candidates').doc();
    const candidateId = candidateRef.id;

    let resumeUrl = '';

    if (resumeFile && resumeFile.size > 0) {
      const buffer = Buffer.from(await resumeFile.arrayBuffer());
      let bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET;
      
      if (bucketName && bucketName.includes('.firebasestorage.app')) {
        bucketName = bucketName.replace('.firebasestorage.app', '.appspot.com');
      }
      
      const bucket = adminStorage.bucket(bucketName);
      const fileName = `resumes/${companyCode}/${jobId}/${candidateId}_${resumeFile.name}`;
      const file = bucket.file(fileName);
      
      await file.save(buffer, {
        contentType: resumeFile.type,
      });

      const [url] = await file.getSignedUrl({
        action: 'read',
        expires: '01-01-2099',
      });
      resumeUrl = url;
    }

    await candidateRef.set({
      name,
      email,
      phone,
      stage: 'APPLIED',
      talentPoolConsent,
      customAnswers,
      resumeUrl,
      aiScore: 0,
      aiDecisionLog: '',
      appliedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, candidateId });
  } catch (error: any) {
    console.error('Failed to submit application:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
