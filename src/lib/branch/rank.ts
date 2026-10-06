import { RankWeight, type RankType } from '@/constants/rankWeight';

/**
 * RankType 이면 해당 가중치(10~100)를 반환하고, 아니면 0을 반환한다.
 */
export function rankWeightOf(rank: unknown): number {
  if (typeof rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, rank)) {
    return RankWeight[rank as RankType];
  }
  return 0;
}

/**
 * 직급 가중치가 지정한 최소 직급 이상인지 판정한다.
 */
export function isRankAtLeast(rank: unknown, min: RankType): boolean {
  const minWeight = RankWeight[min];
  return rankWeightOf(rank) >= minWeight;
}
