// DB app.can(db/migrations/0002_hardening.sql:51-55)과 같은 행위 포함 규칙. 단 manage 는 grant·revoke 를 포함하지 않는다.
const MANAGE_COVERS = new Set(['manage', 'read', 'write', 'create', 'update', 'delete', 'set', 'cancel']);

export function grantActionCovers(grantAction: string, requested: string): boolean {
  const granted = grantAction.toLowerCase();
  const wanted = requested.toLowerCase();
  if (granted === '') return false;
  if (granted === '*' || granted === 'admin') return true;
  if (granted === wanted) return true;
  return granted === 'manage' && MANAGE_COVERS.has(wanted);
}
