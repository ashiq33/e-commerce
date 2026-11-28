// Creates a staff account WITHOUT putting a password in any file or in your shell history.
// Usage (inside /server):  npm run create-admin
import readline from 'node:readline';
import { prisma } from '../config/prisma';
import { hashPassword } from '../services/auth';
import { passwordSchema } from '../validators';

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (rl as any)._writeToOutput = (s: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (rl as any).output.write(muted ? (s.trim() ? '*' : s) : s);
    };
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
    muted = hidden;
  });
}

async function main() {
  const roles = await prisma.role.findMany({ where: { name: { not: 'CUSTOMER' } } });
  if (roles.length === 0) {
    console.error('No roles found. Run "npm run db:seed" first.');
    process.exit(1);
  }
  const name = await ask('Full name: ');
  const email = (await ask('Email: ')).toLowerCase();
  const roleName = (await ask(`Role (${roles.map((r) => r.name).join(', ')}) [SUPER_ADMIN]: `)) || 'SUPER_ADMIN';
  const password = await ask('Password (min 8 chars, letters + numbers): ', true);
  const again = await ask('Repeat password: ', true);

  if (!name || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Name and a valid email are required');
  if (password !== again) throw new Error('Passwords do not match');
  passwordSchema.parse(password);
  const role = roles.find((r) => r.name === roleName);
  if (!role) throw new Error(`Unknown role "${roleName}"`);
  if (await prisma.user.findUnique({ where: { email } })) throw new Error('A user with that email already exists');

  const user = await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password), roleId: role.id } });
  await prisma.auditLog.create({ data: { userId: user.id, action: 'staff.create_cli', entity: 'User', entityId: user.id, meta: { role: role.name } } });
  console.log(`\nCreated ${role.name} account for ${email}. You can sign in at /admin.`);
}

main()
  .catch((e) => {
    console.error('\nFailed:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
