import 'dotenv/config';
import { Prisma } from '../src/generated/prisma/client';
import { prisma } from '../src/lib/prisma';

async function main() {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  if (!email) throw new Error('Set ADMIN_BOOTSTRAP_EMAIL to the existing account email.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('ADMIN_BOOTSTRAP_EMAIL is not a valid email address.');
  }

  await prisma.$transaction(async tx => {
    const existingAdmins = await tx.user.count({ where: { role: 'ADMIN' } });
    if (existingAdmins > 0) {
      throw new Error('An administrator already exists. Bootstrap is one-time only.');
    }

    const target = await tx.user.findUnique({
      where: { email },
      select: { id: true, email: true, role: true, isActive: true, emailVerifiedAt: true },
    });
    if (!target) throw new Error('Account not found. Register the account first.');
    if (!target.isActive) throw new Error('The target account is disabled.');
    if (!target.emailVerifiedAt) throw new Error('Verify the target account email before administrator bootstrap.');
    if (target.role !== 'CUSTOMER') {
      throw new Error('Only an active CUSTOMER account can be promoted by initial bootstrap.');
    }

    const changed = await tx.user.updateMany({
      where: { id: target.id, role: 'CUSTOMER', isActive: true },
      data: { role: 'ADMIN' },
    });
    if (changed.count !== 1) throw new Error('Account changed concurrently; bootstrap was not completed.');
    console.info(`Initial administrator created for ${target.email}.`);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

main()
  .catch(error => {
    console.error('Administrator bootstrap failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
