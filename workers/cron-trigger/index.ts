import { runV2Cron } from '../../src/server/cron/v2CronSchedule';

interface Env {
  BASE_URL?: string;
  CRON_SECRET?: string;
}

interface ScheduledController {
  cron: string;
}

interface ExecutionContext {
  waitUntil(p: Promise<unknown>): void;
}

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runV2Cron(controller.cron, env.BASE_URL ?? '', env.CRON_SECRET ?? '', (u, i) => fetch(u, i)));
  },
};
