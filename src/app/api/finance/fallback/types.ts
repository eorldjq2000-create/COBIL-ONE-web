export * from '@/lib/excelValidation';

export class FallbackProcessingError extends Error {
  committedCount: number;
  committedBatches: number;
  totalParsed: number;

  constructor(
    message: string,
    committedCount = 0,
    committedBatches = 0,
    totalParsed = 0
  ) {
    super(message);
    this.name = 'FallbackProcessingError';
    this.committedCount = committedCount;
    this.committedBatches = committedBatches;
    this.totalParsed = totalParsed;
  }
}
