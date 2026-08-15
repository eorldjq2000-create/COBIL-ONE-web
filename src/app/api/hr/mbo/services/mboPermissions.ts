import { RankWeight } from '@/constants/rankWeight';

export function checkIsDirectorOrAbove(userData: any): boolean {
  const isMaster = userData.role === 'master';
  const weight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
  return isMaster || weight >= RankWeight['이사'];
}

export function checkIsBranchManager(userData: any, branch: string): boolean {
  const weight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
  return weight === RankWeight['지점장'] && userData.branch === branch;
}
