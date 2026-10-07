/** 트랜잭션 안에서 던져 route 가 상태코드로 바꾸는 구분 가능한 오류(500 방지) */
export class BranchApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "BranchApiError";
  }
}
