import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, ymd, rec, nul, upd } from './master2_zod';

const ecoCreate = z
  .object({ title: txt(), effective_on: nul(ymd()) })
  .strict();

const impactCreate = z
  .object({ eco_id: uuid(), resource_type: txt(), resource_id: uuid(), impact: rec() })
  .strict();

const drawingCreate = z
  .object({
    eco_id: nul(uuid()),
    item_id: uuid(),
    drawing_no: txt(),
    revision: txt(),
    file_object_id: nul(uuid()),
  })
  .strict();

export const master2EcoResources: ResourceDef[] = [
  {
    name: 'engineering-change-orders',
  readOnly: true,
    table: 'engineering_change_order',
    resourceType: 'engineering_change_order',
    createSchema: ecoCreate,
    updateSchema: upd(ecoCreate),
    listColumns: ['document_no', 'title', 'effective_on', 'status', 'created_at'],
    filters: ['document_no', 'status', 'effective_on'],
    // effective_on 은 발효 예정일이지 문서일자가 아니라 docDateColumn 을 두지 않는다(오늘 KST 기준 번호)
    documentType: 'ECO',
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['IMPACT_REVIEW'],
      IMPACT_REVIEW: ['APPROVED'],
      APPROVED: ['EFFECTIVE', 'CANCELLED'],
    },
    editableStatuses: ['DRAFT'],
    cancellable: false,
  },
  {
    // ECO(APPROVED 보유)의 하위 행 — 범용 장치에 부모 상태 검사가 없어 readOnly
    name: 'eco-impacts',
    table: 'eco_impact',
    resourceType: 'eco_impact',
    readOnly: true,
    createSchema: impactCreate,
    listColumns: ['eco_id', 'resource_type', 'resource_id', 'created_at'],
    filters: ['eco_id'],
    cancellable: false,
  },
  {
    // eco_id(부모 FK)로 승인된 ECO 에 붙을 수 있어 readOnly
    name: 'drawing-revisions',
    table: 'drawing_revision',
    resourceType: 'drawing_revision',
    readOnly: true,
    createSchema: drawingCreate,
    listColumns: ['eco_id', 'item_id', 'drawing_no', 'revision', 'file_object_id', 'status', 'created_at'],
    filters: ['eco_id', 'item_id', 'status'],
    cancellable: false,
  },
];
