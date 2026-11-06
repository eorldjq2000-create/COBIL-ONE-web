import type { ResourceDef } from '../types';
import { hrCoreResources } from './hr_approval_hr1';
import { hrShiftPolicyResources } from './hr_approval_shift';
import { hrLeaveRecruitResources } from './hr_approval_hr2';
import { hrEducationExitResources } from './hr_approval_hr3';
import { approvalResources } from './hr_approval_appr';

// 도메인 지도 21(인사)·23(결재) 절 전 테이블 등록 정보. index.ts 연결은 통합 계약이 한다.
export const hrapprovalResources: ResourceDef[] = [
  ...hrCoreResources,
  ...hrShiftPolicyResources,
  ...hrLeaveRecruitResources,
  ...hrEducationExitResources,
  ...approvalResources,
];
