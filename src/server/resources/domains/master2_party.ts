import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, ymd, rec, opt, nul, upd } from './master2_zod';

const siteCreate = z
  .object({
    party_id: uuid(),
    site_code: txt(),
    name: txt(),
    address: opt(rec()),
    valid_from: ymd(),
    valid_to: nul(ymd()),
  })
  .strict();

const contactCreate = z
  .object({
    party_id: uuid(),
    name: txt(),
    masked_contact: nul(txt()),
    valid_from: ymd(),
    valid_to: nul(ymd()),
  })
  .strict();

// 암호문(bytea) 열은 범용 장치가 받지 않는다 → 생성 불가(readOnly)
const bankCreate = z
  .object({
    party_id: uuid(),
    bank_code: txt(),
    masked_account: txt(),
    key_version: txt(),
  })
  .strict();

const roleCreate = z
  .object({
    party_id: uuid(),
    role_type: z.enum(['CUSTOMER', 'SUPPLIER', 'SUBCONTRACTOR', 'CARRIER']),
    valid_from: ymd(),
    valid_to: nul(ymd()),
  })
  .strict();

export const master2PartyResources: ResourceDef[] = [
  {
    name: 'party-sites',
    table: 'party_site',
    resourceType: 'party_site',
    createSchema: siteCreate,
    updateSchema: upd(siteCreate, 'party_id', 'site_code'),
    listColumns: ['party_id', 'site_code', 'name', 'valid_from', 'valid_to', 'created_at'],
    filters: ['party_id', 'valid_from'],
    cancellable: true,
  },
  {
    name: 'party-contacts',
    table: 'party_contact',
    resourceType: 'party_contact',
    requireMfa: true,
    hiddenColumns: ['email_ciphertext', 'phone_ciphertext'],
    createSchema: contactCreate,
    updateSchema: upd(contactCreate, 'party_id'),
    listColumns: ['party_id', 'name', 'masked_contact', 'valid_from', 'valid_to', 'created_at'],
    filters: ['party_id', 'valid_from'],
    cancellable: true,
  },
  {
    name: 'party-bank-accounts',
    table: 'party_bank_account',
    resourceType: 'party_bank_account',
    readOnly: true,
    hiddenColumns: ['account_ciphertext', 'account_hmac'],
    createSchema: bankCreate,
    listColumns: ['party_id', 'bank_code', 'masked_account', 'key_version', 'status', 'created_at'],
    filters: ['party_id', 'status'],
    initialStatus: 'PENDING',
    transitions: {
      PENDING: ['VERIFIED'],
      VERIFIED: ['ACTIVE'],
      ACTIVE: ['REVOKED'],
    },
    editableStatuses: ['PENDING'],
    cancellable: false,
  },
  {
    name: 'party-roles',
    table: 'party_role',
    resourceType: 'party_role',
    createSchema: roleCreate,
    updateSchema: upd(roleCreate, 'party_id', 'role_type', 'valid_from'),
    listColumns: ['party_id', 'role_type', 'valid_from', 'valid_to', 'created_at'],
    filters: ['party_id', 'valid_from'],
    cancellable: true,
  },
];
