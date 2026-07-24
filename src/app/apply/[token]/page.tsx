import { adminDb } from '@/lib/firebase-admin';
import ApplyForm from './ApplyForm';
import { notFound } from 'next/navigation';

export default async function JobApplyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  
  if (!token) return notFound();

  // 1. Fetch PublicJob metadata by token
  const publicDoc = await adminDb.collection('PublicJobs').doc(token).get();
  
  if (!publicDoc.exists) {
    return notFound();
  }

  const publicData = publicDoc.data()!;
  
  if (publicData.isClosed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-neutral-900">
        <div className="bg-white dark:bg-neutral-800 p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">채용 마감</h2>
          <p className="text-gray-500">해당 공고는 이미 마감되었습니다.</p>
        </div>
      </div>
    );
  }

  const { companyCode, jobId } = publicData;

  // 2. Fetch actual Job Posting details
  const jobDoc = await adminDb.collection('Companies').doc(companyCode).collection('JobPostings').doc(jobId).get();
  
  if (!jobDoc.exists || jobDoc.data()?.status === 'CLOSED') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-neutral-900">
        <div className="bg-white dark:bg-neutral-800 p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">채용 마감</h2>
          <p className="text-gray-500">해당 공고는 마감되었거나 삭제되었습니다.</p>
        </div>
      </div>
    );
  }

  const jobData = jobDoc.data()!;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white dark:bg-neutral-800 p-8 rounded-2xl shadow-xl">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{jobData.title}</h1>
          <p className="text-lg text-indigo-600 dark:text-indigo-400 font-semibold mb-8">{jobData.position}</p>
          
          <ApplyForm 
            companyCode={companyCode} 
            jobId={jobId} 
            questions={jobData.formSnapshot || []} 
          />
        </div>
      </div>
    </div>
  );
}
