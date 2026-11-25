import { doc, getDoc, setDoc, updateDoc, runTransaction } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { isLocalInstallMode } from '@/lib/local/localMode'

export interface DepartmentBudget {
  department_id: string
  company_code: string
  allocated_budget: number // 할당 예산
  commitment_amount: number // 2-Phase Commit 가점유 금액
  actual_amount: number // 최종 집행 확정 금액
  carried_over_amount: number // 당월/당해 이월금
  transferred_amount: number // 전용(Transfer) 순변동액
  year_month: string // "2026-08"
}

export type BlockType = 'NONE' | 'SOFT_BLOCK' | 'HARD_BLOCK'

export interface BudgetCheckResult {
  allowed: boolean
  blockType: BlockType
  availableAmount: number
  message: string
}

/**
 * 부서별 예산 잔액 & Hard/Soft Block 판정 연산
 */
export function calculateBudgetStatus(
  budget: DepartmentBudget,
  requestedAmount: number
): BudgetCheckResult {
  const totalLimit = budget.allocated_budget + budget.carried_over_amount + budget.transferred_amount
  const currentUsage = budget.commitment_amount + budget.actual_amount
  const available = totalLimit - currentUsage

  if (requestedAmount <= available) {
    return {
      allowed: true,
      blockType: 'NONE',
      availableAmount: available,
      message: '예산 범위 내 정상 승인 가능',
    }
  }

  const excess = requestedAmount - available
  const excessPercent = (excess / totalLimit) * 100

  // 예산 10% 초과 시 Soft Block (전결권자 예외 승인), 20% 이상 초과 시 Hard Block (원천 차단)
  if (excessPercent > 20) {
    return {
      allowed: false,
      blockType: 'HARD_BLOCK',
      availableAmount: available,
      message: `[Hard Block] 예산한도 ${excessPercent.toFixed(1)}% 초과! 원천 차단됩니다.`,
    }
  }

  return {
    allowed: true,
    blockType: 'SOFT_BLOCK',
    availableAmount: available,
    message: `[Soft Block] 예산 ${excessPercent.toFixed(1)}% 초과. 임원/전결권자 승인이 필요합니다.`,
  }
}

/**
 * 2-Phase Commit Phase 1: 예산 가점유 (Commitment) 원자적 락
 */
export async function reserveBudgetCommitment(
  company_code: string,
  deptId: string,
  yearMonth: string,
  amount: number
): Promise<boolean> {
  if (isLocalInstallMode() || !db) return false
  const budgetRef = doc(db, 'Companies', company_code, 'Budgets', `${deptId}_${yearMonth}`)
  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(budgetRef)
      if (!snap.exists()) {
        throw new Error('해당 부서 예산 문서가 존재하지 않습니다.')
      }
      const data = snap.data() as DepartmentBudget
      const check = calculateBudgetStatus(data, amount)
      if (check.blockType === 'HARD_BLOCK') {
        throw new Error(check.message)
      }

      transaction.update(budgetRef, {
        commitment_amount: (data.commitment_amount || 0) + amount,
        updated_at: new Date().toISOString(),
      })
    })
    return true
  } catch (err) {
    console.error('[Budget Commitment Lock Error]', err)
    return false
  }
}

/**
 * 2-Phase Commit Phase 2: 결재 완료 시 실제 집행(Actual) 전환 또는 반려 시 릴리즈
 */
export async function finalizeBudgetCommitment(
  company_code: string,
  deptId: string,
  yearMonth: string,
  amount: number,
  approved: boolean
): Promise<void> {
  if (isLocalInstallMode() || !db) return
  const budgetRef = doc(db, 'Companies', company_code, 'Budgets', `${deptId}_${yearMonth}`)
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(budgetRef)
    if (!snap.exists()) return
    const data = snap.data() as DepartmentBudget
    const newCommitment = Math.max(0, (data.commitment_amount || 0) - amount)
    const newActual = approved ? (data.actual_amount || 0) + amount : data.actual_amount || 0

    transaction.update(budgetRef, {
      commitment_amount: newCommitment,
      actual_amount: newActual,
      updated_at: new Date().toISOString(),
    })
  })
}
