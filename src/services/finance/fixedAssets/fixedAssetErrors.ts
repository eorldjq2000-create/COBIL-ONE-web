export class FixedAssetStoreError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, code = 'FIXED_ASSET_STORE_ERROR', status = 400) {
    super(message);
    this.name = 'FixedAssetStoreError';
    this.status = status;
    this.code = code;
  }
}

export class FixedAssetNotFoundError extends FixedAssetStoreError {
  constructor(message = '자산을 찾을 수 없습니다.') {
    super(message, 'ASSET_NOT_FOUND', 404);
    this.name = 'FixedAssetNotFoundError';
  }
}

export class FixedAssetConflictError extends FixedAssetStoreError {
  constructor(message: string, code = 'ASSET_CONFLICT', status = 409) {
    super(message, code, status);
    this.name = 'FixedAssetConflictError';
  }
}

export class FixedAssetLockedError extends FixedAssetStoreError {
  constructor(
    message = 'LOCKED_AFTER_DEPRECIATION: 감가상각 이력이 있는 자산은 기본 정보(자산명, 범주, 부서, 메모)만 수정할 수 있습니다.',
    code = 'LOCKED_AFTER_DEPRECIATION',
    status = 400
  ) {
    super(message, code, status);
    this.name = 'FixedAssetLockedError';
  }
}
