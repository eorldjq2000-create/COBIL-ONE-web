"use client";

import { useState, useEffect, useCallback } from "react";
import { useCoinConfirm } from "@/contexts/CoinConfirmContext";

export interface Employee {
  id: string;
  name: string;
  duty_assignment_date: string; // 직무 배치 예정일
  safety_training_completed: boolean; // 안전교육 완료 여부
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
}

export interface EducationStats {
  totalCount: number;
  pendingReviewCount: number;
  completedCount: number;
}

async function readFileAsBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export function useEducationCompliances(employeeCount: number, employees: Employee[]) {
  const { requestPayment } = useCoinConfirm();
  const [requiredCourses, setRequiredCourses] = useState<string[]>([]);
  const [safetyAlerts, setSafetyAlerts] = useState<string[]>([]);
  const [records, setRecords] = useState<EducationRecord[]>([]);
  const [stats, setStats] = useState<EducationStats>({
    totalCount: 0,
    pendingReviewCount: 0,
    completedCount: 0,
  });

  // ① 상시근로자 수(5인, 10인, 50인 등) 변동 감지 및 법정의무교육 매핑
  useEffect(() => {
    const courses = ["개인정보보호 교육 (연 1회)"];
    
    if (employeeCount >= 5) {
      courses.push("직장 내 성희롱 예방교육 (연 1회)");
      courses.push("퇴직연금 교육 (연 1회, 도입 사업장)");
    }
    if (employeeCount >= 10) {
      courses.push("직장 내 괴롭힘 예방교육 (의무 수립 취업규칙 반영)");
    }
    if (employeeCount >= 50) {
      courses.push("장애인 인식개선 교육 (연 1회)");
      courses.push("산업안전보건교육 (분기별 의무)");
    }

    setRequiredCourses(courses);
  }, [employeeCount]);

  // ② "직무 배치 예정일 전 안전보건교육 미이수" 신입사원 예외 경보 감지
  useEffect(() => {
    const alerts: string[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    employees.forEach((emp) => {
      if (!emp.safety_training_completed && emp.duty_assignment_date) {
        const targetDate = new Date(emp.duty_assignment_date);
        targetDate.setHours(0, 0, 0, 0);

        // 직무 배치 당일 또는 직무 배치 전일까지 미이수한 고위험군 감지
        if (targetDate.getTime() <= today.getTime()) {
          alerts.push(
            `[치명적 경고] ${emp.name} 사원의 직무 배치 예정일(${emp.duty_assignment_date})이 임박했으나 채용 시 안전보건교육이 미완료 상태입니다. 직무 배치 전 교육 이수가 강제됩니다.`
          );
        }
      }
    });

    setSafetyAlerts(alerts);
  }, [employees]);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadEducationRecords = useCallback(async () => {
    try {
      const response = await fetch("/api/hr/education");
      if (response.ok) {
        const data = await response.json();
        setRecords(data.records || []);
        if (data.stats) setStats(data.stats);
      }
    } catch (err) {
      console.error("Failed to load education records:", err);
    }
  }, []);

  useEffect(() => {
    loadEducationRecords();
  }, [loadEducationRecords]);

  // 신입사원 법정의무교육 예약 API 통신
  const registerNewHireEducation = async (payload: any) => {
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/hr/education", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REGISTER_NEW_HIRE_EDUCATION",
          payload: {
            employee_id: payload.employeeId || payload.employee_id,
            duty_assignment_date: payload.dutyAssignmentDate || payload.duty_assignment_date || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to register education");
      await loadEducationRecords();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  // 수료증 검증 API 통신 (서버가 실제 바이트 SHA-256 계산 & PENDING_REVIEW 등록)
  const validateOcrCertificate = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      throw new Error("Payload Too Large: 업로드 파일 크기는 최대 2MB 이하로 제한됩니다.");
    }

    const isConfirmed = await requestPayment(10, '교육 수료증 OCR 검증');
    if (!isConfirmed) return false;

    setIsSubmitting(true);
    setError(null);
    try {
      const base64Data = await readFileAsBase64(file);
      const response = await fetch("/api/hr/education", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "VALIDATE_OCR_CERTIFICATE",
          payload: {
            ocrParsedData: {
              completion_date: new Date().toISOString().slice(0, 10),
              course_name: "채용 시 안전보건교육",
              course_version: "2026_V1",
              student_name: "신규 입사자",
              fileName: file.name,
            },
            fileBase64: base64Data,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to validate OCR certificate");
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
    requiredCourses,
    safetyAlerts,
    records,
    stats,
    loadEducationRecords,
    registerNewHireEducation,
    validateOcrCertificate,
    isSubmitting,
    error,
  };
}
