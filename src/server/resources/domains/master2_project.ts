import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, ymd, nul, upd, int4 } from './master2_zod';

const projectCreate = z
  .object({
    project_code: txt(),
    name: txt(),
    party_id: nul(uuid()),
    starts_on: ymd(),
    ends_on: nul(ymd()),
  })
  .strict();

const memberCreate = z
  .object({ project_id: uuid(), member_id: uuid(), valid_from: ymd(), valid_to: nul(ymd()) })
  .strict();

const taskCreate = z
  .object({
    project_id: uuid(),
    parent_id: nul(uuid()),
    title: txt(),
    assignee_id: nul(uuid()),
    due_date: nul(ymd()),
    planned_minutes: nul(int4().min(0)),
  })
  .strict();

const timesheetCreate = z
  .object({
    member_id: uuid(),
    project_id: nul(uuid()),
    project_task_id: nul(uuid()),
    work_date: ymd(),
    minutes: int4().min(1),
  })
  .strict();

export const master2ProjectResources: ResourceDef[] = [
  {
    name: 'projects',
    table: 'project',
    resourceType: 'project',
    createSchema: projectCreate,
    updateSchema: upd(projectCreate, 'project_code'),
    listColumns: ['project_code', 'name', 'party_id', 'starts_on', 'ends_on', 'status', 'created_at'],
    filters: ['project_code', 'party_id', 'status', 'starts_on'],
    initialStatus: 'PLANNED',
    transitions: {
      PLANNED: ['ACTIVE'],
      ACTIVE: ['ON_HOLD'],
      ON_HOLD: ['COMPLETED', 'CANCELLED'],
    },
    editableStatuses: ['PLANNED'],
    cancellable: true,
  },
  {
    name: 'project-members',
    table: 'project_member',
    resourceType: 'project_member',
    createSchema: memberCreate,
    updateSchema: upd(memberCreate, 'project_id', 'member_id', 'valid_from'),
    listColumns: ['project_id', 'member_id', 'valid_from', 'valid_to', 'created_at'],
    filters: ['project_id', 'valid_from'],
    cancellable: true,
  },
  {
    name: 'project-tasks',
    table: 'project_task',
    resourceType: 'project_task',
    createSchema: taskCreate,
    updateSchema: upd(taskCreate, 'project_id', 'parent_id'),
    listColumns: ['project_id', 'parent_id', 'title', 'assignee_id', 'due_date', 'planned_minutes', 'status', 'created_at'],
    filters: ['project_id', 'status', 'due_date'],
    cancellable: true,
  },
  {
    name: 'timesheets',
    table: 'timesheet',
    resourceType: 'timesheet',
    createSchema: timesheetCreate,
    updateSchema: upd(timesheetCreate, 'member_id', 'project_id', 'project_task_id'),
    listColumns: ['member_id', 'project_id', 'project_task_id', 'work_date', 'minutes', 'status', 'created_at'],
    filters: ['member_id', 'project_id', 'project_task_id', 'status', 'work_date'],
    initialStatus: 'DRAFT',
    transitions: { DRAFT: ['SUBMITTED'], SUBMITTED: ['APPROVED', 'REJECTED'] },
    editableStatuses: ['DRAFT'],
    cancellable: true,
  },
];
