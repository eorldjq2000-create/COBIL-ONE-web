'use client';

import { z } from 'zod';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { employeeSchema, row, useHrRows } from './hr/useHrRows';

export interface EducationRecord {
  id: string; type: string; status: string; employee_id?: string; file_hash?: string;
  ocr_parsed_data?: { completion_date?: string; course_name?: string; student_name?: string; [key: string]: unknown } | null;
  created_at: string; reviewed_by?: string; reviewed_at?: string; reason?: string;
}
const educationSchema = z.object({ ...row, code: z.string(), name: z.string(), category: z.string(),
  legal_frequency_months: z.number().int(), target_audience: z.string(), status: z.string() });
const registrationSchema = z.object({ ...row, education_id: z.uuid(), employee_id: z.uuid(),
  registered_at: z.string(), approved_by: z.uuid().nullable(), notes: z.string().nullable(), status: z.string() });
const recordSchema = z.object({ ...row, education_id: z.uuid(), employee_id: z.uuid(),
  registration_id: z.uuid().nullable(), completed_on: z.string(), expires_on: z.string().nullable(), institution: z.string().nullable(), status: z.string() });
const createSchema = z.object({ education_id: z.uuid(), employee_id: z.uuid(),
  registered_at: z.iso.datetime({ offset: true }), notes: z.string().trim().max(1000).nullable() }).strict();

export function useEducationCompliances() {
  const employees = useHrRows('employees', employeeSchema);
  const courses = useHrRows('statutory-educations', educationSchema);
  const registrations = useHrRows('education-registrations', registrationSchema);
  const records = useHrRows('education-records', recordSchema);
  const mutation = useV2Mutation('education-registrations', registrations.context);
  const registerNewHire = async (input: z.input<typeof createSchema>) => {
    if (!registrations.context.enabled) throw new Error('회사·지점을 선택하세요.');
    await mutation.mutate(createSchema.parse(input));
    await registrations.refetch();
  };
  const reviewCertificate = async (id: string, to: 'APPROVED' | 'REJECTED') => {
    const item = registrations.data?.find(item => item.id === id);
    if (!item || item.status !== 'APPLIED' || !registrations.context.enabled) throw new Error('신청을 선택하세요.');
    await mutation.mutate({ from: 'APPLIED', to }, { id, action: 'transition' });
    await registrations.refetch();
  };
  return { employees: employees.data ?? [], courses: courses.data ?? [], registrations: registrations.data ?? [],
    records: records.data ?? [], registerNewHire, reviewCertificate,
    isSubmitting: mutation.loading, loading: employees.loading || courses.loading || registrations.loading || records.loading,
    error: employees.error || courses.error || registrations.error || records.error };
}
