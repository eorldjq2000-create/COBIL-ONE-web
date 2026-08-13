import { NextResponse, NextRequest } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  try {
    const { userData, status } = await verifyUser(request);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company code found' }, { status: 400 });
    }

    const body = await request.json();
    const { action, payload } = body;

    if (!action || !payload) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    if (action === 'CREATE_TEMPLATE') {
      const ref = adminDb.collection('Companies').doc(company_code).collection('JobTemplates').doc();
      await ref.set({
        name: payload.templateName,
        questions: payload.questions,
        // eslint-disable-next-line no-restricted-syntax -- read by src/hooks/useRecruitingAts.ts (orderBy('createdAt', 'desc'))
        createdAt: FieldValue.serverTimestamp()
      });
      return NextResponse.json({ success: true, id: ref.id });
    }

    if (action === 'CREATE_POSTING') {
      const token = Math.random().toString(36).substring(2, 13);
      const postingRef = adminDb.collection('Companies').doc(company_code).collection('JobPostings').doc();
      const publicRef = adminDb.collection('PublicJobs').doc(token);

      const batch = adminDb.batch();

      batch.set(postingRef, {
        ...payload.data,
        publicToken: token,
        status: 'ACTIVE',
        // eslint-disable-next-line no-restricted-syntax -- read by src/hooks/useRecruitingAts.ts (orderBy('createdAt', 'desc'))
        createdAt: FieldValue.serverTimestamp()
      });

      batch.set(publicRef, {
        token,
        // eslint-disable-next-line no-restricted-syntax -- read by src/app/[lang]/apply/link/[token]/page.tsx (fallback check company_code || companyCode)
        company_code,
        jobId: postingRef.id,
        title: payload.data.title || '채용 공고',
        deadline: payload.data.deadline || null,
        experienceLevel: payload.data.experienceLevel || [],
        education: payload.data.education || '',
        employmentType: payload.data.employmentType || '',
        salaryDesc: payload.data.salaryDesc || '',
        location: payload.data.location || '',
        isClosed: false,
        // eslint-disable-next-line no-restricted-syntax -- PublicJobs collection timestamp schema
        updatedAt: FieldValue.serverTimestamp()
      });

      await batch.commit();

      return NextResponse.json({ success: true, id: postingRef.id });
    }

    if (action === 'UPDATE_POSTING') {
      const { postingId, data, token } = payload;
      const postingRef = adminDb.collection('Companies').doc(company_code).collection('JobPostings').doc(postingId);
      
      const batch = adminDb.batch();
      batch.update(postingRef, {
        ...data,
        // eslint-disable-next-line no-restricted-syntax -- JobPostings timestamp schema
        updatedAt: FieldValue.serverTimestamp()
      });

      if (token) {
        const publicRef = adminDb.collection('PublicJobs').doc(token);
        // eslint-disable-next-line no-restricted-syntax -- PublicJobs timestamp schema
        const publicUpdate: any = { updatedAt: FieldValue.serverTimestamp() };
        
        if (data.title !== undefined) publicUpdate.title = data.title;
        if (data.deadline !== undefined) publicUpdate.deadline = data.deadline;
        if (data.experienceLevel !== undefined) publicUpdate.experienceLevel = data.experienceLevel;
        if (data.education !== undefined) publicUpdate.education = data.education;
        if (data.employmentType !== undefined) publicUpdate.employmentType = data.employmentType;
        if (data.salaryDesc !== undefined) publicUpdate.salaryDesc = data.salaryDesc;
        if (data.location !== undefined) publicUpdate.location = data.location;
        if (data.isClosed !== undefined) publicUpdate.isClosed = data.isClosed;

        batch.set(publicRef, publicUpdate, { merge: true });
      }

      await batch.commit();
      return NextResponse.json({ success: true });
    }

    if (action === 'CLOSE_POSTING') {
      const { postingId, token } = payload;
      const postingRef = adminDb.collection('Companies').doc(company_code).collection('JobPostings').doc(postingId);
      
      const batch = adminDb.batch();
      batch.update(postingRef, {
        status: 'CLOSED',
        // eslint-disable-next-line no-restricted-syntax -- JobPostings timestamp schema
        updatedAt: FieldValue.serverTimestamp()
      });

      if (token) {
        const publicRef = adminDb.collection('PublicJobs').doc(token);
        batch.set(publicRef, {
          isClosed: true,
          // eslint-disable-next-line no-restricted-syntax -- PublicJobs timestamp schema
          updatedAt: FieldValue.serverTimestamp()
        }, { merge: true });
      }

      await batch.commit();
      return NextResponse.json({ success: true });
    }

    if (action === 'UPDATE_CANDIDATE_STAGE') {
      const { postingId, candidateId, stage, aiDecisionLog } = payload;
      const ref = adminDb.collection('Companies').doc(company_code)
        .collection('JobPostings').doc(postingId)
        .collection('Candidates').doc(candidateId);
      
      const updateData: any = {
        stage,
        // eslint-disable-next-line no-restricted-syntax -- Candidates timestamp schema, read by src/hooks/useRecruitingAts.ts
        updatedAt: FieldValue.serverTimestamp()
      };
      
      if (aiDecisionLog) {
        updateData.aiDecisionLog = aiDecisionLog;
      }
      
      await ref.update(updateData);
      return NextResponse.json({ success: true });
    }

    if (action === 'DEDUCT_AI_COIN') {
      const companyRef = adminDb.collection('Companies').doc(company_code);
      const COIN_COST = 100;
      
      const success = await adminDb.runTransaction(async (transaction) => {
        const companyDoc = await transaction.get(companyRef);
        if (!companyDoc.exists) return false;
        const data = companyDoc.data();
        let currentBalance = data?.ai_token_balance;
        
        if (currentBalance === undefined) {
          // Field does not exist, assume default 10000 tokens
          currentBalance = 10000;
          transaction.update(companyRef, {
            ai_token_balance: 10000 - COIN_COST
          });
        } else {
          if (currentBalance < COIN_COST) {
            throw new Error('NOT_ENOUGH_COIN');
          }
          transaction.update(companyRef, {
            ai_token_balance: FieldValue.increment(-COIN_COST)
          });
        }
        return true;
      });
      
      if (!success) {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, deducted: COIN_COST });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  } catch (error: any) {
    console.error('HR ATS API Error:', error);
    if (error.message === 'NOT_ENOUGH_COIN') {
      return NextResponse.json({ error: 'Not enough AI coins' }, { status: 402 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
