import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { getSettings } from './services/settings';
import { startSourcingScheduler, stopSourcingScheduler } from './services/sourcing/scheduler';

const app = createApp();
const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`Lavish Things API listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
  Promise.all([prisma.$connect(), getSettings()])
    .then(() => {
      if (env.SOURCING_AGENT_ENABLED) startSourcingScheduler();
    })
    .catch((err) => {
      console.error('Warmup failed:', err);
    });
});

const shutdown = async () => {
  stopSourcingScheduler();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
