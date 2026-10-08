import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HQ_BRANCH_UID, COMMON_BRANCH } from '@/lib/branch/branchScope'
import { useWarehouseMutations, resolveWarehouseBranchUid } from './useWarehouseMutations'

const mockAddDoc = vi.fn()
const mockUpdateDoc = vi.fn()

vi.mock('@/lib/firebase', () => ({
  db: { _type: 'mockDb' }
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: any, ...paths: string[]) => ({ _type: 'collection', paths })),
  doc: vi.fn((_db: any, ...paths: string[]) => ({ _type: 'doc', paths })),
  addDoc: (...args: any[]) => mockAddDoc(...args),
  updateDoc: (...args: any[]) => mockUpdateDoc(...args),
  serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'),
  increment: vi.fn((n: number) => ({ _type: 'increment', n }))
}))

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    cancelQueries: vi.fn(),
    getQueryData: vi.fn(),
    setQueryData: vi.fn(),
    invalidateQueries: vi.fn()
  }),
  useMutation: (config: any) => config
}))

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(),
    error: vi.fn(),
    success: vi.fn()
  }
}))

describe('BRE6 창고 클라이언트 쓰기 branch_uid 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAddDoc.mockResolvedValue({ id: 'new_list_id' })
    mockUpdateDoc.mockResolvedValue(undefined)
  })

  it('지점 직원 → 본인 uid', async () => {
    const staffUser = { role: 'staff', rank: '사원', branch_uid: 'B1' }
    const mutations = useWarehouseMutations('COMPANY_A', staffUser)
    await (mutations.createListMutation as any).mutationFn({
      company_code: 'COMPANY_A',
      list_name: '제1공장창고',
      branch_id: 'OTHER_BRANCH'
    })

    expect(mockAddDoc).toHaveBeenCalledTimes(1)
    const docData = mockAddDoc.mock.calls[0][1]
    expect(docData.branch_uid).toBe('B1')
    expect(docData.list_name).toBe('제1공장창고')
    expect(resolveWarehouseBranchUid(staffUser, 'OTHER_BRANCH')).toBe('B1')
  })

  it('본사 → \'HQ\'', async () => {
    const hqUser = { role: 'staff', rank: '사원', branch: 'HQ' }
    const mutations = useWarehouseMutations('COMPANY_A', hqUser)
    await (mutations.createListMutation as any).mutationFn({
      company_code: 'COMPANY_A',
      list_name: '본사중앙창고',
      branch_id: HQ_BRANCH_UID
    })

    expect(mockAddDoc).toHaveBeenCalledTimes(1)
    const docData = mockAddDoc.mock.calls[0][1]
    expect(docData.branch_uid).toBe(HQ_BRANCH_UID)
    expect(resolveWarehouseBranchUid(hqUser, HQ_BRANCH_UID)).toBe(HQ_BRANCH_UID)
  })

  it('전사 선택 \'B2\' → \'B2\'', async () => {
    const masterUser = { role: 'master', company_code: 'COMPANY_A' }
    const mutations = useWarehouseMutations('COMPANY_A', masterUser)
    await (mutations.createListMutation as any).mutationFn({
      company_code: 'COMPANY_A',
      list_name: '부산제2창고',
      branch_id: 'B2'
    })

    expect(mockAddDoc).toHaveBeenCalledTimes(1)
    const docData = mockAddDoc.mock.calls[0][1]
    expect(docData.branch_uid).toBe('B2')
    expect(resolveWarehouseBranchUid(masterUser, 'B2')).toBe('B2')
  })

  it('전사 선택 \'공통\' → \'공통\'', async () => {
    const masterUser = { role: 'master', company_code: 'COMPANY_A' }
    const mutations = useWarehouseMutations('COMPANY_A', masterUser)
    await (mutations.createListMutation as any).mutationFn({
      company_code: 'COMPANY_A',
      list_name: '전사공용창고',
      branch_id: COMMON_BRANCH
    })

    expect(mockAddDoc).toHaveBeenCalledTimes(1)
    const docData = mockAddDoc.mock.calls[0][1]
    expect(docData.branch_uid).toBe(COMMON_BRANCH)
    expect(resolveWarehouseBranchUid(masterUser, COMMON_BRANCH)).toBe(COMMON_BRANCH)
  })

  it('update 페이로드에 키 없음', async () => {
    const mutations = useWarehouseMutations('COMPANY_A')
    await (mutations.updateListMutation as any).mutationFn({
      company_code: 'COMPANY_A',
      listId: 'list_123',
      list_name: '창고이름변경',
      branch_id: 'B2',
      branch_uid: 'B2'
    })

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1)
    const updateData = mockUpdateDoc.mock.calls[0][1]
    expect(updateData).not.toHaveProperty('branch_uid')
    expect('branch_uid' in updateData).toBe(false)
    expect(updateData.list_name).toBe('창고이름변경')
  })
})
