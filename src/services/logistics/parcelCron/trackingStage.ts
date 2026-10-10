import type { StageContext, StageResult } from './stageTypes';

// PX-5c/5d 가 채움
export async function runTrackingStage(_ctx: StageContext): Promise<StageResult> {
  return {
    stage: 'tracking',
    ok: true,
    processed: 0,
    skipped: 0,
  };
}
