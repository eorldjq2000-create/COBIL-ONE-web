"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useCoinConfirm } from "@/contexts/CoinConfirmContext";
import { getStatutoryCourses, StatutoryCourse } from "@/lib/hr/statutoryEducation";

export interface Employee {
  id: string;
  name: string;
  duty_assignment_date?: string;
  safety_training_completed?: boolean;
}

export interface EducationRecord {
  id: string;
  type: string;
  status: string;
  employee_id?: string;
  file_hash?: string;
  ocr_parsed_data?: {
    completion_date?: string;
    course_name?: string;
    student_name?: string;
    [key: string]: unknown;
  } | null;
  created_at: string;
  reviewed_by?: string;
  reviewed_at?: string;
  reason?: string;
}

export interface EducationStats {
  totalCount: number;
  pendingReviewCount: number;
  completedCount: number;
}

export interface NewHireAlert {
  id: string;
  employee_id: string;
  employee_name: string;
  duty_assignment_date: string;
  status: string;
  message: string;
}

async function readFileAsBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export function useEducationCompliances() {
  const { requestPayment } = useCoinConfirm();
  const [employeeCount, setEmployeeCount] = useState<number>(0);
  const [employees, setEmployees] = useState<Array<{ id: string; name: string }>>([]);
  const [newHireAlerts, setNewHireAlerts] = useState<NewHireAlert[]>([]);
  const [records, setRecords] = useState<EducationRecord[]>([]);
  const [stats, setStats] = useState<EducationStats>({ totalCount: 0, pendingReviewCount: 0, completedCount: 0 });
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const courses: StatutoryCourse[] = useMemo(() => getStatutoryCourses(employeeCount), [employeeCount]);
  const requiredCourses = useMemo(() => courses.map((c) => `${c.name} (${c.cycle}) - ${c.mode}`), [courses]);
  const safetyAlerts = useMemo(() => newHireAlerts.map((a) => a.message), [newHireAlerts]);

  const loadEducationRecords = useCallback(async () => {
    try {
      const response = await fetch("/api/hr/education");
      if (response.ok) {
        const data = await response.json();
        setRecords(data.records || []);
        if (data.stats) setStats(data.stats);
        if (typeof data.employeeCount === 'number') setEmployeeCount(data.employeeCount);
        if (Array.isArray(data.newHireAlerts)) setNewHireAlerts(data.newHireAlerts);
        if (Array.isArray(data.employees)) setEmployees(data.employees);
      }
    } catch (err) {
      console.error("Failed to load education records:", err);
    }
  }, []);

  useEffect(() => {
    loadEducationRecords();
  }, [loadEducationRecords]);

  const registerNewHire = async (payload: { employeeId: string; dutyAssignmentDate: string }) => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/hr/education", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REGISTER_NEW_HIRE_EDUCATION",
          payload: { employee_id: payload.employeeId, duty_assignment_date: payload.dutyAssignmentDate },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "신입사원 교육 등록에 실패했습니다.");
      await loadEducationRecords();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const reviewCertificate = async (payload: { recordId: string; decision: 'APPROVE' | 'REJECT'; reason?: string }) => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/hr/education", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVIEW_CERTIFICATE",
          payload: { record_id: payload.recordId, decision: payload.decision, reason: payload.reason },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "수료증 검토 처리에 실패했습니다.");
      await loadEducationRecords();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const validateOcrCertificate = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) throw new Error("Payload Too Large: 업로드 파일 크기는 최대 2MB 이하로 제한됩니다.");
    const isConfirmed = await requestPayment(10, '교육 수료증 OCR 검증');
    if (!isConfirmed) return false;
    setIsSubmitting(true);
    setError(null);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await fetch("/api/hr/education", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "VALIDATE_OCR_CERTIFICATE",
          payload: {
            ocrParsedData: { completion_date: new Date().toISOString().slice(0, 10), course_name: "채용 시 안전보건교육", fileName: file.name },
            fileBase64: base64Data,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "수료증 검증 접수에 실패했습니다.");
      await loadEducationRecords();
      return true;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    employeeCount,
    employees,
    courses,
    requiredCourses,
    newHireAlerts,
    safetyAlerts,
    records,
    stats,
    loadEducationRecords,
    registerNewHire,
    registerNewHireEducation: registerNewHire,
    reviewCertificate,
    validateOcrCertificate,
    isSubmitting,
    error,
  };
}
