import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { INTEGRATION_SECTIONS, maskSecret, type IntegrationSectionKey } from '@/lib/integrations/registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const session = await verifyAdmin(req);
    if (!session) {
      return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    }

    const [globalApisSnap, featureFlagsSnap, masterApisSnap] = await Promise.all([
      adminDb.collection('system_config').doc('global_apis').get(),
      adminDb.collection('SystemSettings').doc('FeatureFlags').get(),
      adminDb.collection('System_Config').doc('MasterAPIs').get(),
    ]);

    const globalApis = globalApisSnap.exists ? globalApisSnap.data() || {} : {};
    const featureFlags = featureFlagsSnap.exists ? featureFlagsSnap.data() || {} : {};
    const masterApis = masterApisSnap.exists ? masterApisSnap.data() || {} : {};
    const killSwitches = masterApis.kill_switches || {};

    const responseSections: Record<string, any> = {};

    for (const [sectionKey, sectionMeta] of Object.entries(INTEGRATION_SECTIONS)) {
      const keysResult = sectionMeta.keys.map((meta) => {
        let rawVal: any;

        if (meta.storage.collection === 'system_config' && meta.storage.doc === 'global_apis') {
          rawVal = globalApis[meta.storage.field];
        } else if (meta.storage.collection === 'SystemSettings' && meta.storage.doc === 'FeatureFlags') {
          rawVal = featureFlags[meta.storage.field];
        } else if (meta.storage.collection === 'System_Config' && meta.storage.doc === 'MasterAPIs') {
          const switchKey = meta.storage.field.replace('kill_switches.', '');
          rawVal = killSwitches[switchKey];
        } else {
          // company scope keys - general GET reports default status
          rawVal = undefined;
        }

        const isSet = rawVal !== undefined && rawVal !== null && rawVal !== '';
        const enabled = typeof rawVal === 'boolean' ? rawVal : undefined;

        if (meta.secret) {
          const masked = maskSecret(rawVal);
          return {
            key: meta.key,
            label: meta.label,
            secret: true,
            set: masked.set,
            last4: masked.last4,
            enabled,
            customerReadPath: meta.customerReadPath,
            specDiffNote: meta.specDiffNote,
          };
        }

        return {
          key: meta.key,
          label: meta.label,
          secret: false,
          set: isSet,
          value: isSet && !meta.secret && typeof rawVal !== 'object' ? rawVal : undefined,
          enabled,
          customerReadPath: meta.customerReadPath,
          specDiffNote: meta.specDiffNote,
        };
      });

      responseSections[sectionKey] = {
        title: sectionMeta.title,
        description: sectionMeta.description,
        keys: keysResult,
      };
    }

    return NextResponse.json({
      success: true,
      sections: responseSections,
    });
  } catch {
    return createErrorResponse('INTEGRATIONS_GET_FAILED', 500);
  }
}
