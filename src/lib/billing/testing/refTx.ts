import { createStrictTx } from './strictTx';

/**
 * 테스트 전용: ref 객체의 get/create/set/update/delete 로 위임하는 엄격 트랜잭션(읽기→쓰기 순서 강제).
 * 기존 테스트의 문서별 목(doc().get/create/set/update)을 그대로 두고 runTransaction 만 붙일 때 쓴다.
 */
export function refDelegatingTx(): any {
  return createStrictTx({
    get: (ref: any) => ref.get(),
    create: (ref: any, data: any) => ref.create?.(data),
    set: (ref: any, data: any, opts?: any) => ref.set?.(data, opts),
    update: (ref: any, data: any) => ref.update?.(data),
    delete: (ref: any) => ref.delete?.(),
  });
}
