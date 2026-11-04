import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission, checkWritePermission } from '@/utils/permissions/serverPermissions';
import { explodeBOM, BOMNode } from '@/lib/mrp/bomExplosionEngine';
import { loadMrpInput } from '@/lib/mrp/mrpDataLoader';
import { kstDateStringAfterDays } from '@/lib/kst';
import { computeRunId, getMrpRun, saveMrpRun } from '@/lib/mrp/mrpRunStore';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    if (!userCompanyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const { targetOrderQty, targetDueDate, bomTree, productId, force } = await req.json();

    if (!targetOrderQty || targetOrderQty <= 0) {
      return NextResponse.json({ error: '유효한 목표 생산 수량을 입력해야 합니다.' }, { status: 400 });
    }

    const uid = authResult.uid || (authResult.userData && authResult.userData.uid) || '';
    const callerRole = authResult.userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin';

    // 1. bomTree(클라이언트 트리) 경로 — 조회 권한(canViewProduction) 필요
    if (bomTree && Array.isArray(bomTree) && bomTree.length > 0) {
      const canView =
        isMasterOrAdmin ||
        (await checkViewPermission(uid, userCompanyCode, 'canViewProduction', db, authResult.userData));
      if (!canView) {
        return NextResponse.json({ error: '생산/MRP 조회 권한이 없습니다. (권한: canViewProduction)' }, { status: 403 });
      }

      const effectiveDueDate = targetDueDate || kstDateStringAfterDays(14);
      const { materials, hasCircularRef, totalEstimatedCost } = explodeBOM(
        bomTree as BOMNode[],
        targetOrderQty,
        effectiveDueDate
      );

      return NextResponse.json({
        success: true,
        targetOrderQty,
        targetDueDate: effectiveDueDate,
        materials,
        totalEstimatedCost,
        hasCircularRef,
      });
    }

    // 2. productId 경로 — 실행/저장 권한(master|admin || canWriteProduction || canManageWarehouse) 필요
    const targetProductId = productId ? String(productId).trim() : '';
    if (!targetProductId) {
      return NextResponse.json({ error: 'bomTree 또는 제품 ID(productId)가 필요합니다.' }, { status: 400 });
    }

    const canWrite =
      isMasterOrAdmin ||
      (await checkWritePermission(uid, userCompanyCode, 'canWriteProduction', db)) ||
      (await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db));
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MRP 실행 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const effectiveDueDate = targetDueDate || kstDateStringAfterDays(14);
    const runId = computeRunId(targetProductId, targetOrderQty, effectiveDueDate);

    if (!force) {
      const existingRun = await getMrpRun(db, userCompanyCode, runId);
      if (existingRun) {
        return NextResponse.json({
          success: true,
          targetOrderQty: existingRun.qty,
          targetDueDate: existingRun.dueDate,
          materials: existingRun.materials,
          totalEstimatedCost: existingRun.totalEstimatedCost,
          hasCircularRef: (existingRun.cycleItems && existingRun.cycleItems.length > 0) || false,
          flags: existingRun.flags,
          cycleItems: existingRun.cycleItems,
          runId,
          reused: true,
        });
      }
    }

    const loaderResult = await loadMrpInput(db, userCompanyCode, {
      productKey: targetProductId,
      qty: targetOrderQty,
    });

    if (!loaderResult.root) {
      return NextResponse.json({ error: 'BOM을 찾을 수 없습니다.' }, { status: 400 });
    }

    const { materials, hasCircularRef, totalEstimatedCost, cycleItems } = explodeBOM(
      [loaderResult.root],
      targetOrderQty,
      effectiveDueDate
    );

    const leadTimeAssumedSet = new Set(loaderResult.flags.leadTimeAssumedItems || []);
    const decoratedMaterials = materials.map((m) => {
      const vendorStatus = m.preferredVendorId ? '확인됨' : '거래처 미지정';
      const leadTimeAssumed = leadTimeAssumedSet.has(m.itemId) || leadTimeAssumedSet.has(m.itemName);
      return {
        ...m,
        vendorStatus,
        leadTimeAssumed,
      };
    });

    const createdBy = uid;
    await saveMrpRun(db, userCompanyCode, runId, {
      source: { type: 'MANUAL' },
      productId: targetProductId,
      qty: targetOrderQty,
      dueDate: effectiveDueDate,
      materials: decoratedMaterials,
      totalEstimatedCost,
      flags: loaderResult.flags,
      cycleItems,
      createdBy,
    });

    return NextResponse.json({
      success: true,
      targetOrderQty,
      targetDueDate: effectiveDueDate,
      materials: decoratedMaterials,
      totalEstimatedCost,
      hasCircularRef,
      flags: loaderResult.flags,
      cycleItems,
      runId,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
