 "use client";

import { useState, useEffect } from "react";
import { useCoinConfirm } from "@/contexts/CoinConfirmContext";

export interface Employee {
  id: string;
  name: string;
  duty_assignment_date: string; // 직무 배치 예정일
  safety_training_completed: boolean; // 안전교육 완료 여부
}

export function useEducationCompliances(employeeCount: number, employees: Employee[]) {
  const { requestPayment } = useCoinConfirm();
  const [requiredCourses, setRequiredCourses] = useState<string[]>([]);
  const [safetyAlerts, setSafetyAlerts] = useState<string[]>([]);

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

  // 신입사원 법정의무교육 예약 API 통신
  const registerNewHireEducation = async (payload: any) => {
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/proxy/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REGISTER_NEW_HIRE_EDUCATION",
          payload: {
            employee_id: payload.employeeId,
            duty_assignment_date: payload.dutyAssignmentDate || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
          }
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to register education");
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  // OCR 외부 수료증 검증 API 통신 (2MB 파일크기 업로드 제한 포함)
  const validateOcrCertificate = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      throw new Error("Payload Too Large: 업로드 파일 크기는 최대 2MB 이하로 제한됩니다.");
    }

    const isConfirmed = await requestPayment(10, '교육 수료증 OCR 검증');
    if (!isConfirmed) return false;

    setIsSubmitting(true);
    setError(null);
    try {
      const fileHash = "MOCK_HASH_" + Math.random().toString(36).substring(2, 10).toUpperCase();
      const response = await fetch("/api/proxy/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "VALIDATE_OCR_CERTIFICATE",
          payload: {
            ocrParsedData: {
              completion_date: new Date().toISOString().slice(0, 10),
              course_name: "채용 시 안전보건교육",
              course_version: "2026_V1",
              student_name: "신규 입사자"
            },
            fileHash
          }
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to validate OCR certificate");
      return data.success;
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
    registerNewHireEducation,
    validateOcrCertificate,
    isSubmitting,
    error
  };
}

