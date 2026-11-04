import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getAdminApp } from '@/lib/firebase-admin';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { verifyAdmin, createErrorResponse, logAuditEvent, constantTimeCompare } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    // 1. Enforce Admin Session Verification (Fail-Closed)
    const adminSession = await verifyAdmin(req);

    // Rate Limit Check (limit: 3 per 3600s)
    const rateLimit = await checkRateLimit(`admin_deploy_rules_${adminSession.uid}`, 3, 3600);
    if (!rateLimit.success) {
      return NextResponse.json(
        {
          error: 'RATE_LIMIT_EXCEEDED: Too many requests. Deploy rules limit exceeded.',
          limit: rateLimit.limit,
          remaining: rateLimit.remaining,
          reset: rateLimit.reset,
        },
        { status: 429 }
      );
    }

    // SuperAdmin Check (before deploy token check)
    if (adminSession.superAdmin === false) {
      return createErrorResponse('AUTH_FORBIDDEN: SuperAdmin privilege required.', 403);
    }

    // 2. Double Security Check: Header Deploy Secret Verification
    const expectedDeployToken = process.env.ADMIN_DEPLOY_SECRET;
    if (!expectedDeployToken) {
      return createErrorResponse('CONFIG_ERROR: ADMIN_DEPLOY_SECRET not configured.', 500);
    }

    const deployToken = req.headers.get('x-deploy-token');
    if (!deployToken || !constantTimeCompare(deployToken, expectedDeployToken)) {
      await logAuditEvent('DEPLOY_RULES_UNAUTHORIZED', adminSession, {
        reason: 'Invalid deploy token',
        provided: deployToken ? 'yes' : 'no',
      });
      return createErrorResponse('AUTH_FAILED: Deploy token mismatch.', 401);
    }

    // 3. Request Body Guard: Custom rules submission is strictly forbidden
    const body = await req.json().catch(() => ({}));
    if (body && 'rules' in body) {
      return createErrorResponse(
        'INVALID_REQUEST: Providing custom rules in request body is strictly forbidden. Rules are deployed exclusively from repository firestore.rules.',
        400
      );
    }

    // 4. Read committed firestore.rules from repository root
    const rulesPath = path.join(process.cwd(), 'firestore.rules');
    let rulesString = '';
    try {
      rulesString = fs.readFileSync(rulesPath, 'utf8');
    } catch (err: any) {
      return createErrorResponse(`CONFIG_ERROR: Failed to read firestore.rules from repository: ${err?.message}`, 500);
    }

    if (!rulesString || rulesString.trim() === '') {
      return createErrorResponse('CONFIG_ERROR: firestore.rules is empty.', 500);
    }

    // 5. Security Invariant Validation on repository rules
    if (!rulesString.includes('allow write: if false;')) {
      return createErrorResponse(
        'SECURITY_VIOLATION: Firestore rules must contain API-First write protection (allow write: if false;)',
        400
      );
    }

    if (!rulesString.includes('isSuperAdmin()')) {
      return createErrorResponse(
        'SECURITY_VIOLATION: Firestore rules must contain isSuperAdmin() protection.',
        400
      );
    }

    // 6. Compute SHA-256 Digest of the deployed rules
    const rulesSha256 = crypto.createHash('sha256').update(rulesString, 'utf8').digest('hex');

    // 7. Audit Log
    console.log(`[SECURITY_AUDIT] Admin ${adminSession.email} (${adminSession.uid}) deploying Firestore rules (sha256: ${rulesSha256})...`);

    const app = getAdminApp();
    const rulesClient = getSecurityRules(app);

    // 8. Release Firestore Ruleset
    await rulesClient.releaseFirestoreRulesetFromSource(rulesString);

    // 9. Save Audit Trail Entry
    await logAuditEvent('DEPLOY_RULES_SUCCESS', adminSession, {
      rulesSha256,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: 'Firestore security rules successfully deployed.',
      deployedBy: adminSession.email,
      rulesSha256,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    const message = error.message || 'DEPLOY_RULES_FAILED';
    const status = message.includes('AUTH') ? 401 : message.includes('CONFIG') ? 500 : 400;
    return createErrorResponse(message, status);
  }
}
