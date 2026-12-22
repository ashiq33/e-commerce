import { prisma } from '../config/prisma';
import { triggerSourcingRun } from '../services/sourcing/agent';

async function main() {
  console.log('Running Lavish Things Autonomous Sourcing Agent...');
  const result = await triggerSourcingRun({ triggerType: 'SCHEDULED' });
  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((err) => {
    console.error('Sourcing agent run failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
