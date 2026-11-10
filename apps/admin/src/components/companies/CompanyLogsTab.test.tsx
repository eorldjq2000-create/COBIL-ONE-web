import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// 1. Firebase Firestore 모킹
const mockCollection = vi.fn((_db: any, name: string) => ({ type: 'collection', name }))
const mockWhere = vi.fn((field: string, op: string, val: any) => ({ type: 'where', field, op, val }))
const mockOrderBy = vi.fn((field: string, dir?: string) => ({ type: 'orderBy', field, dir }))
const mockLimit = vi.fn((n: number) => ({ type: 'limit', n }))
const mockQuery = vi.fn((...args: any[]) => ({ type: 'query', args }))
const mockGetDocs = vi.fn()

vi.mock('firebase/firestore', () => ({
  collection: (db: any, name: string) => mockCollection(db, name),
  where: (field: string, op: any, val: any) => mockWhere(field, op, val),
  orderBy: (field: string, dir?: any) => mockOrderBy(field, dir),
  limit: (n: number) => mockLimit(n),
  query: (...args: any[]) => mockQuery(...args),
  getDocs: (q: any) => mockGetDocs(q),
}))

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    currentUser: null as { getIdToken?: () => Promise<string> } | null,
  },
}))

vi.mock('@/lib/firebase', () => ({
  db: { app: 'mock-db' },
  auth: mockAuth,
}))

const fetchMock = vi.fn()
global.fetch = fetchMock as any

// 2. React Hook 하네스 (Node 환경)
let hookStates: any[] = []
let hookIndex = 0
let prevDepsMap = new Map<number, any[] | undefined>()
let currentProps: any = null
let lastTree: any = null
let isRendering = false
let pendingEffects: Array<() => void | (() => void)> = []

function mockUseState(initialValue: any) {
  const currentIndex = hookIndex++
  if (currentIndex >= hookStates.length) {
    hookStates.push(typeof initialValue === 'function' ? initialValue() : initialValue)
  }
  const setState = (newVal: any) => {
    hookStates[currentIndex] = typeof newVal === 'function' ? newVal(hookStates[currentIndex]) : newVal
    if (!isRendering && currentProps) rerender(currentProps)
  }
  return [hookStates[currentIndex], setState]
}

function mockUseEffect(fn: () => void | (() => void), deps?: any[]) {
  const currentIndex = hookIndex++
  const prevDeps = prevDepsMap.get(currentIndex)
  if (!prevDeps || !deps || deps.some((d, i) => !Object.is(d, prevDeps[i]))) {
    prevDepsMap.set(currentIndex, deps ? [...deps] : undefined)
    pendingEffects.push(fn)
  }
}

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: (init: any) => mockUseState(init),
    useEffect: (fn: any, deps: any) => mockUseEffect(fn, deps),
    default: {
      ...actual,
      useState: (init: any) => mockUseState(init),
      useEffect: (fn: any, deps: any) => mockUseEffect(fn, deps),
    },
  }
})

import CompanyLogsTab from './CompanyLogsTab'

function resetHarness() {
  hookStates = []
  hookIndex = 0
  prevDepsMap.clear()
  currentProps = null
  lastTree = null
  pendingEffects = []
  isRendering = false
}

function rerender(props: any) {
  currentProps = props
  hookIndex = 0
  isRendering = true
  lastTree = CompanyLogsTab(props)
  isRendering = false
  const effects = [...pendingEffects]
  pendingEffects = []
  for (const fn of effects) fn()
  return lastTree
}

function render(props: any) {
  resetHarness()
  return rerender(props)
}

function getHtml() {
  return lastTree ? renderToStaticMarkup(lastTree) : ''
}

describe('CompanyLogsTab 단위 테스트', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetHarness()
    mockAuth.currentUser = null
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (input: any) => {
      const url = String(input)
      if (url.includes('company-err')) {
        throw new Error('FAILED_PRECONDITION: missing index')
      }
      return {
        ok: true,
        json: async () => ({ rows: [] }),
      }
    })
    mockGetDocs.mockResolvedValue({ docs: [] })
  })

  it('1. 렌더 시 GET /api/admin/audit-log?companyId=...&limit=20 정확히 1회 호출된다', async () => {
    render({ companyId: 'company-test-123', companyName: '테스트회사' })
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
    const expectedUrl = `/api/admin/audit-log?companyId=${encodeURIComponent('company-test-123')}&limit=20`
    expect(fetchMock).toHaveBeenCalledWith(expectedUrl, expect.any(Object))
    expect(mockGetDocs).toHaveBeenCalledTimes(0)
    expect(mockQuery).toHaveBeenCalledTimes(0)
  })

  it('2. 다른 companyId로 rerender 시 마지막 요청 URL이 그 값으로 바뀐다', async () => {
    render({ companyId: 'company-first', companyName: '첫번째회사' })
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/admin/audit-log?companyId=${encodeURIComponent('company-first')}&limit=20`,
        expect.any(Object)
      )
    })
    rerender({ companyId: 'company-second', companyName: '두번째회사' })
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        `/api/admin/audit-log?companyId=${encodeURIComponent('company-second')}&limit=20`,
        expect.any(Object)
      )
    })
    expect(mockGetDocs).toHaveBeenCalledTimes(0)
    expect(mockQuery).toHaveBeenCalledTimes(0)
  })

  it('3. getDocs가 reject되면 에러 문구가 화면에 뜬다', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGetDocs.mockRejectedValueOnce(new Error('FAILED_PRECONDITION: missing index'))
    render({ companyId: 'company-err', companyName: '에러회사' })

    await vi.waitFor(() => {
      const html = getHtml()
      expect(html).toContain('감사 로그를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
      expect(html).not.toContain('최근 관리자 변경 로그가 없습니다.')
    })
    expect(spy).toHaveBeenCalledWith('Admin logs error:', expect.any(Error))
    spy.mockRestore()
  })

  it('4. 결과 0건일 때 "로그 없음" 문구 표시 (에러 문구와 다름)', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rows: [] }),
    })
    render({ companyId: 'company-empty', companyName: '빈로그회사' })

    await vi.waitFor(() => {
      const html = getHtml()
      expect(html).toContain('최근 관리자 변경 로그가 없습니다.')
      expect(html).not.toContain('감사 로그를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
    })
    expect('최근 관리자 변경 로그가 없습니다.').not.toBe('감사 로그를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
    expect(mockGetDocs).toHaveBeenCalledTimes(0)
    expect(mockQuery).toHaveBeenCalledTimes(0)
  })

  it('5. companyId가 빈 문자열일 때 쿼리 0회 및 안내 문구 표시', async () => {
    render({ companyId: '', companyName: '무명회사' })
    expect(mockGetDocs).not.toHaveBeenCalled()
    expect(mockQuery).not.toHaveBeenCalled()
    expect(getHtml()).toContain('회사 ID가 지정되지 않았습니다.')
    expect(getHtml()).not.toContain('로그 불러오는 중...')
  })

  it('6. 토큰이 있을 때 headers에 Authorization Bearer 토큰이 있고 limit=20이 URL에 있음, 토큰 없으면 Authorization 헤더 없음', async () => {
    mockAuth.currentUser = {
      getIdToken: vi.fn(async () => 'mock-admin-token-xyz'),
    }
    render({ companyId: 'company-auth', companyName: '토큰회사' })
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
    const [urlWithToken, initWithToken] = fetchMock.mock.calls[0]
    expect(urlWithToken).toContain('limit=20')
    expect(urlWithToken).toContain(`companyId=${encodeURIComponent('company-auth')}`)
    expect(initWithToken?.headers?.['Authorization']).toBe('Bearer mock-admin-token-xyz')

    fetchMock.mockClear()
    mockAuth.currentUser = null
    render({ companyId: 'company-no-auth', companyName: '무토큰회사' })
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
    const [urlNoToken, initNoToken] = fetchMock.mock.calls[0]
    expect(urlNoToken).toContain('limit=20')
    expect(urlNoToken).toContain(`companyId=${encodeURIComponent('company-no-auth')}`)
    expect(initNoToken?.headers?.['Authorization']).toBeUndefined()

    expect(mockGetDocs).toHaveBeenCalledTimes(0)
    expect(mockQuery).toHaveBeenCalledTimes(0)
  })
})
