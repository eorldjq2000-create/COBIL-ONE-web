import { describe, it, expect } from 'vitest'
import {
  hasPermission,
  isCompanyWideScope,
  evaluateEffectivePermission,
  PermissionContext,
} from './permissions'
import type { AppUser } from '@/contexts/AuthContext'

describe('permissions.ts - 권한 로직 테스트', () => {
  describe('hasPermission', () => {
    it('role === "master" 또는 "admin" 인 경우 모든 권한 프리패스 (always true)', () => {
      const masterUser = { role: 'master' } as unknown as AppUser
      const adminUser = { role: 'admin' } as unknown as AppUser

      expect(hasPermission(masterUser, 'canWriteFinance')).toBe(true)
      expect(hasPermission(adminUser, 'canWriteSales')).toBe(true)
    })

    it('custom_permissions에 명시적으로 false가 있으면 프리패스가 아닌 이상 차단', () => {
      const user = {
        role: 'user',
        rank: '부장',
        custom_permissions: {
          canWriteFinance: false,
        },
      } as unknown as AppUser

      // 40 이상(부장=80)이라 매트릭스상으로는 허용될 조건이지만 custom_permissions가 false이므로 차단
      expect(hasPermission(user, 'canWriteFinance', 40)).toBe(false)
    })

    it('쓰기 권한(WRITE_PERMISSION_KEYS)은 매트릭스도 없고 명시값도 없으면 기본 차단(false)', () => {
      const user = {
        role: 'user',
        rank: '사원',
      } as unknown as AppUser

      expect(hasPermission(user, 'canWriteFinance')).toBe(false)
    })

    it('쓰기 권한(WRITE_PERMISSION_KEYS)에 대해 매트릭스 또는 숫자 임계값이 만족하면 true 반환', () => {
      const user = {
        role: 'user',
        rank: '과장', // RankWeight['과장'] = 40
      } as unknown as AppUser

      // 숫자 레거시 임계값 40 이상이므로 true
      expect(hasPermission(user, 'canWriteFinance', 40)).toBe(true)
      // 숫자 레거시 임계값 50 이상에는 미달하므로 false
      expect(hasPermission(user, 'canWriteFinance', 50)).toBe(false)
    })
  })

  describe('isCompanyWideScope', () => {
    it('role이 master/admin이거나 rank가 이사 이상이면 true', () => {
      expect(isCompanyWideScope('사원', 'master')).toBe(true)
      expect(isCompanyWideScope('이사', 'user')).toBe(true)
      expect(isCompanyWideScope('대표', 'user')).toBe(true)
    })

    it('rank가 이사 미만(부장, 팀장 등)이고 role이 일반 유저면 false', () => {
      expect(isCompanyWideScope('부장', 'user')).toBe(false)
      expect(isCompanyWideScope('팀장', 'user')).toBe(false)
      expect(isCompanyWideScope('사원', 'user')).toBe(false)
      expect(isCompanyWideScope(undefined, 'user')).toBe(false)
    })
  })

  describe('evaluateEffectivePermission', () => {
    it('customValue === false면 매트릭스 값과 무관하게 차단(allowed: false, source: "individual")', () => {
      const context: PermissionContext = {
        userData: {
          role: 'user',
          rank: '이사',
          custom_permissions: {
            canWriteFinance: false,
          },
        },
        deptAllowedModules: null,
        matrix: {
          '이사': { canWriteFinance: true },
        },
        isLegacyFallback: false,
      }

      const result = evaluateEffectivePermission(context, 'canWriteFinance')
      expect(result.allowed).toBe(false)
      expect(result.source).toBe('individual')
    })

    it('customValue === true면 무조건 허용(allowed: true, source: "individual")', () => {
      const context: PermissionContext = {
        userData: {
          role: 'user',
          rank: '사원',
          custom_permissions: {
            canWriteFinance: true,
          },
        },
        deptAllowedModules: null,
        matrix: null,
        isLegacyFallback: false,
      }

      const result = evaluateEffectivePermission(context, 'canWriteFinance')
      expect(result.allowed).toBe(true)
      expect(result.source).toBe('individual')
    })

    it('userData가 없으면 tenant_mismatch로 차단', () => {
      const context: PermissionContext = {
        userData: null,
        deptAllowedModules: null,
        matrix: null,
        isLegacyFallback: false,
      }

      const result = evaluateEffectivePermission(context, 'canWriteFinance')
      expect(result.allowed).toBe(false)
      expect(result.source).toBe('tenant_mismatch')
    })
  })
})
