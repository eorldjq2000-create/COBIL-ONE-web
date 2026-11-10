import { adminDb } from '@/lib/firebase-admin';
import ApplyForm from './ApplyForm';
import { notFound } from 'next/navigation';
import { Calendar, Briefcase, GraduationCap, Clock, DollarSign, MapPin } from 'lucide-react';
import { getDictionary } from '@/lib/i18n/getDictionary';

export default async function JobApplyPage({ params }: { params: Promise<{ token: string, lang: string }> }) {
  const { token, lang } = await params;
  const t = await getDictionary(lang || 'ko');
  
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
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">📢 채용 마감</h2>
          <p className="text-gray-500">해당 공고는 이미 마감되었습니다.</p>
        </div>
      </div>
    );
  }

  const company_code = publicData.company_code || publicData['companyCode'];
  const jobId = publicData.jobId;

  // 2. Fetch actual Job Posting details
  const jobDoc = await adminDb.collection('Companies').doc(company_code).collection('JobPostings').doc(jobId).get();
  
  const jobData = jobDoc.exists ? jobDoc.data()! : null;
  const deadline = publicData.deadline || jobData?.deadline;
  const isPastDeadline = deadline ? new Date() > new Date(deadline) : false;
  
  if (!jobDoc.exists || jobData?.status === 'CLOSED' || isPastDeadline) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-neutral-900">
        <div className="bg-white dark:bg-neutral-800 p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">📢 채용 마감</h2>
          <p className="text-gray-500">해당 채용 공고는 마감이 완료되었습니다.</p>
        </div>
      </div>
    );
  }

  const expLevel = publicData.experienceLevel?.length > 0 ? publicData.experienceLevel.join(', ') : jobData?.experienceLevel?.join(', ') || '경력무관';
  const education = publicData.education || jobData?.education || '학력무관';
  const empType = publicData.employmentType || jobData?.employmentType || '회사 내규에 따름';
  const salary = publicData.salaryDesc || jobData?.salaryDesc || '회사 내규에 따름';
  const location = publicData.location || jobData?.location || '회사 내규에 따름';

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white dark:bg-neutral-800 p-8 rounded-2xl shadow-xl mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{jobData!.title}</h1>
          <p className="text-lg text-indigo-600 dark:text-indigo-400 font-semibold mb-8">{jobData!.position}</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 bg-gray-50 dark:bg-neutral-900/50 rounded-xl border border-gray-100 dark:border-neutral-800 mb-8">
            <div className="flex items-start gap-3">
              <Calendar className="w-5 h-5 text-gray-400 mt-0.5" />
              <div>
                <div className="text-xs text-gray-500 mb-0.5">{t('apply.deadline')}</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white">{deadline ? new Date(deadline).toLocaleString(undefined, { timeZone: 'Asia/Seoul' }) : '상시 채용'}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Briefcase className="w-5 h-5 text-gray-400 mt-0.5" />
              <div>
                <div className="text-xs text-gray-500 mb-0.5">{t('apply.experience')}</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white">{expLevel}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <GraduationCap className="w-5 h-5 text-gray-400 mt-0.5" />
              <div>
                <div className="text-xs text-gray-500 mb-0.5">{t('apply.education')}</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white">{education}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-gray-400 mt-0.5" />
              <div>
                <div className="text-xs text-gray-500 mb-0.5">{t('apply.jobType')}</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white">{empType}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <DollarSign className="w-5 h-5 text-gray-400 mt-0.5" />
              <div>
                <div className="text-xs text-gray-500 mb-0.5">{t('apply.salary')}</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white">{salary}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-gray-400 mt-0.5" />
              <div>
                <div className="text-xs text-gray-500 mb-0.5">{t('apply.location')}</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white">{location}</div>
              </div>
            </div>
          </div>
          
          <ApplyForm 
            token={token}
            companyCode={company_code} 
            jobId={jobId} 
            questions={jobData!.formSnapshot || []} 
          />
        </div>
      </div>
    </div>
  );
}
