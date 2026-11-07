import { HttpError } from '../../http/errors';

export async function budgetConflict<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code === '40P01' || code === '40001' || code === '55P03') {
      throw new HttpError(409, 'BUDGET_CONCURRENT_CHANGE', '예산 입력이 변경 중입니다. 다시 요청해 주세요');
    }
    throw error;
  }
}
