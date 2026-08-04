export interface SecurityControls {
  twoFactorAuth: boolean;  // 30점
  ipRestriction: boolean;  // 20점
  dbEncryption: boolean;   // 20점
  passwordCycle: boolean;  // 15점
  regularBackup: boolean;  // 15점
}

export function calculateSecurityScore(controls: SecurityControls): number {
  let score = 0;
  if (controls.twoFactorAuth) score += 30;
  if (controls.ipRestriction) score += 20;
  if (controls.dbEncryption) score += 20;
  if (controls.passwordCycle) score += 15;
  if (controls.regularBackup) score += 15;
  return score;
}
