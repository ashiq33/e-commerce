import { prisma } from '../../config/prisma';
import { getOrCreateAgentConfig, triggerSourcingRun } from './agent';

let timer: NodeJS.Timeout | null = null;
let ticking = false;

export async function runSchedulerTick() {
  if (ticking) return;
  ticking = true;
  try {
    const config = await getOrCreateAgentConfig();
    if (config.isPaused) return;
    if (!config.nextRunAt || config.nextRunAt.getTime() > Date.now()) return;

    const running = await prisma.sourcingRun.findFirst({ where: { status: 'RUNNING' }, select: { id: true } });
    if (running) return;

    await triggerSourcingRun({ triggerType: 'SCHEDULED' });
  } catch (err) {
    console.error('Sourcing scheduler tick failed:', err);
  } finally {
    ticking = false;
  }
}

export function startSourcingScheduler() {
  if (timer) return;
  timer = setInterval(() => {
    void runSchedulerTick();
  }, 60_000);
  timer.unref?.();
  console.log('Sourcing Agent scheduler started (persistent DB-backed polling every 60s).');
}

export function stopSourcingScheduler() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
