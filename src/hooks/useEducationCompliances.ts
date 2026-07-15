 "use client";

import { useState, useEffect } from "react";

export interface Employee {
  id: string;
  name: string;
  duty_assignment_date: string; // 직무 배치 예정일
  safety_training_completed: boolean; // 안전교육 완료 여부
}

export function useEducationCompliances(employeeCount: number, employees: Employee[]) {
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

  return {
    requiredCourses,
    safetyAlerts
  };
}
