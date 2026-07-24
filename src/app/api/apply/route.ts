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
    const resumeUrl = formData.get('resumeUrl') as string;
    const photoUrl = formData.get('photoUrl') as string;
    const candidateIdFromClient = formData.get('candidateId') as string;

    if (!companyCode || !jobId || !name || !email || !resumeUrl || !candidateIdFromClient) {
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

    const candidateRef = adminDb.collection('Companies').doc(companyCode).collection('JobPostings').doc(jobId).collection('Candidates').doc(candidateIdFromClient);
    
    // 멱등성 검증 (Idempotency Check)
    const docSnapshot = await candidateRef.get();
    if (docSnapshot.exists) {
      console.log(`Idempotency: Candidate ${candidateIdFromClient} already processed. Bypassing.`);
      return NextResponse.json({ success: true, candidateId: candidateIdFromClient, message: 'Already processed' });
    }

    await candidateRef.set({
      name,
      email,
      phone,
      stage: 'APPLIED',
      talentPoolConsent,
      customAnswers,
      resumeUrl,
      photoUrl,
      aiScore: 0,
      aiDecisionLog: '',
      appliedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, candidateId: candidateIdFromClient });
  } catch (error: any) {
    console.error('Failed to submit application:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
