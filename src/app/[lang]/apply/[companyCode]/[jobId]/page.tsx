import { adminDb } from '@/lib/firebase-admin';
import ApplyForm from './ApplyForm';
import { notFound, redirect } from 'next/navigation';

// eslint-disable-next-line no-restricted-syntax -- Next.js 동적 라우트 [companyCode] 파라미터 타입 정의
export default async function JobApplyPage({
  params,
}: {
  params: Promise<{ lang?: string; companyCode: string; jobId: string }>;
}) {
  const resolvedParams = await params;
  const lang = resolvedParams.lang || 'ko';
  // eslint-disable-next-line no-restricted-syntax -- Next.js 동적 라우트 세그먼트 [companyCode]
  const company_code = resolvedParams.companyCode;
  const jobId = resolvedParams.jobId;

  // Fetch Job Posting
  const jobDoc = await adminDb.collection('Companies').doc(company_code).collection('JobPostings').doc(jobId).get();

  if (!jobDoc.exists) {
    return notFound();
  }

  const jobData = jobDoc.data()!;
  if (jobData.status === 'CLOSED') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-neutral-900">
        <div className="bg-white dark:bg-neutral-800 p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">채용 마감</h2>
          <p className="text-gray-500">해당 공고는 이미 마감되었습니다.</p>
        </div>
      </div>
    );
  }

  const publicToken = jobData.publicToken || jobId;
  redirect(`/${lang}/apply/link/${publicToken}`);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white dark:bg-neutral-800 p-8 rounded-2xl shadow-xl">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{jobData.title}</h1>
          <p className="text-lg text-indigo-600 dark:text-indigo-400 font-semibold mb-8">{jobData.position}</p>

          <ApplyForm
            company_code={company_code}
            jobId={jobId}
            token={publicToken}
            questions={jobData.formSnapshot || []}
          />
        </div>
      </div>
    </div>
  );
}
