import { describe, expect, it } from 'vitest';
import { grantActionCovers } from './actionMatches';

describe('grantActionCovers', () => {
  it.each([
    ['*', 'read', true],
    ['*', 'grant', true],
    ['admin', 'delete', true],
    ['admin', 'approve', true],
    ['ADMIN', 'read', true],
    ['manage', 'manage', true],
    ['manage', 'read', true],
    ['manage', 'write', true],
    ['manage', 'create', true],
    ['manage', 'update', true],
    ['manage', 'delete', true],
    ['manage', 'set', true],
    ['manage', 'cancel', true],
    ['manage', 'CANCEL', true],
    ['manage', 'approve', false],
    ['manage', 'grant', false],
    ['manage', 'revoke', false],
    ['manage', 'export', false],
    ['read', 'read', true],
    ['READ', 'read', true],
    ['read', 'create', false],
    ['write', 'create', false],
    ['create', 'read', false],
    ['approve', 'read', false],
    ['', 'read', false],
  ])('grantActionCovers 는 DB app.can 과 같은 포함 관계를 따르되 manage 는 grant·revoke 를 포함하지 않는다', (grantAction, requested, expected) => {
    expect(grantActionCovers(grantAction, requested)).toBe(expected);
  });
});
