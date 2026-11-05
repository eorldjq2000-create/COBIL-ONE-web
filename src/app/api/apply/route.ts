import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { checkRateLimit } from '@/lib/rateLimit';
import { z } from 'zod';
import { getApplySecret, verifyResumeToken } from './applyToken';

const idField = z
  .string()
  .min(1)
  .max(128)
  .refine((val) => !val.includes('/'), {
    message: 'Slash is not allowed',
  });

const applySchema = z
  .object({
    company_code: idField,
    jobId: idField,
    candidateId: idField,
    name: z
      .string()
      .transform((v) => v.trim())
      .pipe(z.string().min(1).max(50)),
    email: z.string().email().max(254),
    phone: z.string().max(30).regex(/^[\d+\-\s()]*$/).optional().or(z.literal('')),
    talentPoolAgreed: z.boolean().optional(),
    customAnswers: z.string().max(20000).optional().or(z.literal('')),
    resumeUrl: z.string().min(1),
    photoUrl: z.string().optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    const expectedResumePrefix = `public/코빌원/${data.company_code}/${data.jobId}/${data.candidateId}_resume_`;
    if (!data.resumeUrl.startsWith(expectedResumePrefix)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid resumeUrl format', path: ['resumeUrl'] });
    } else {
      const fileNamePart = data.resumeUrl.slice(expectedResumePrefix.length);
      if (!fileNamePart || !/^[A-Za-z0-9._-]{1,120}$/.test(fileNamePart) || fileNamePart.includes('..')) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid resumeUrl file name format', path: ['resumeUrl'] });
      }
    }

    if (data.photoUrl && data.photoUrl.trim() !== '') {
      const expectedPhotoPrefix = `public/코빌원/${data.company_code}/${data.jobId}/${data.candidateId}_photo_`;
      if (!data.photoUrl.startsWith(expectedPhotoPrefix)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid photoUrl format', path: ['photoUrl'] });
      } else {
        const fileNamePart = data.photoUrl.slice(expectedPhotoPrefix.length);
        if (!fileNamePart || !/^[A-Za-z0-9._-]{1,120}$/.test(fileNamePart) || fileNamePart.includes('..')) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid photoUrl file name format', path: ['photoUrl'] });
        }
      }
    }

    if (data.customAnswers && data.customAnswers.trim() !== '') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.customAnswers);
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'customAnswers is not valid JSON', path: ['customAnswers'] });
        return;
      }

      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'customAnswers must be a plain object', path: ['customAnswers'] });
        return;
      }

      const keys = Object.keys(parsed);
      if (keys.length > 50) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'customAnswers must not contain more than 50 questions', path: ['customAnswers'] });
        return;
      }

      for (const key of keys) {
        const val = (parsed as Record<string, unknown>)[key];
        if (typeof val !== 'string' || val.length > 2000) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `customAnswers value for key "${key}" must be a string <= 2000 chars`, path: ['customAnswers'] });
          return;
        }
      }
    }
  });

function getFormString(entry: FormDataEntryValue | null): string | undefined {
  if (typeof entry === 'string') return entry;
  return undefined;
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const raw = {
      // eslint-disable-next-line no-restricted-syntax -- ApplyForm.tsx가 formData 필드로 companyCode 전송
      company_code: getFormString(formData.get('companyCode')),
      jobId: getFormString(formData.get('jobId')),
      candidateId: getFormString(formData.get('candidateId')),
      name: getFormString(formData.get('name')),
      email: getFormString(formData.get('email')),
      phone: getFormString(formData.get('phone')),
      talentPoolAgreed: formData.get('talentPoolAgreed') === 'true',
      customAnswers: getFormString(formData.get('customAnswers')),
      resumeUrl: getFormString(formData.get('resumeUrl')),
      photoUrl: getFormString(formData.get('photoUrl')),
      resumeToken: getFormString(formData.get('resumeToken')),
    };

    const secret = getApplySecret();
    if (!secret) {
      return NextResponse.json({ error: 'Server secret is not configured' }, { status: 500 });
    }

    const parseResult = applySchema.safeParse(raw);
    if (!parseResult.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const data = parseResult.data;
    const company_code = data.company_code;
    const jobId = data.jobId;
    const candidateId = data.candidateId;

    const tokenVerification = verifyResumeToken(raw.resumeToken, secret, {
      company_code,
      jobId,
      candidateId,
      resumeUrl: data.resumeUrl,
      photoUrl: data.photoUrl,
    });
    if (!tokenVerification.ok) {
      return NextResponse.json({ error: 'INVALID_INPUT', reason: tokenVerification.reason }, { status: 400 });
    }

    const rateLimit = await checkRateLimit(`apply_submit_${company_code}_${jobId}`, 30, 3600);
    if (!rateLimit.success) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const jobRef = adminDb.collection('Companies').doc(company_code).collection('JobPostings').doc(jobId);
    const jobDoc = await jobRef.get();
    if (!jobDoc.exists) {
      return NextResponse.json({ error: 'JOB_NOT_FOUND' }, { status: 404 });
    }
    const jobStatus = jobDoc.data()?.status;
    if (jobStatus === 'CLOSED') {
      return NextResponse.json({ error: 'JOB_CLOSED' }, { status: 403 });
    }

    const candidateRef = jobRef.collection('Candidates').doc(candidateId);
    const docSnapshot = await candidateRef.get();
    if (docSnapshot.exists) {
      console.log(`Idempotency: Candidate ${candidateId} already processed. Bypassing.`);
      return NextResponse.json({ success: true, candidateId, message: 'Already processed' });
    }

    let customAnswers = {};
    if (data.customAnswers && data.customAnswers.trim() !== '') {
      customAnswers = JSON.parse(data.customAnswers);
    }

    await candidateRef.set({
      name: data.name,
      email: data.email,
      phone: data.phone || null,
      stage: 'APPLIED',
      talentPoolAgreed: data.talentPoolAgreed ?? false,
      customAnswers,
      resumeUrl: data.resumeUrl,
      photoUrl: data.photoUrl || null,
      aiScore: 0,
      aiDecisionLog: '',
      appliedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, candidateId });
  } catch (error: any) {
    return apiError(error);
  }
}
