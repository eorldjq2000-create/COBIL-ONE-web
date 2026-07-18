export interface EmployeeEval {
  id: string;
  name: string;
  department: string;
  level: string;
  proposedGrade: 'S' | 'A' | 'B' | 'C' | null;
  history3Years: { year: number; grade: string; raisePct: number }[];
}
