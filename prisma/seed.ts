import { PrismaClient } from '../src/generated/prisma-node/client';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required to seed PostgreSQL.');

const adapter = new PrismaPg({ connectionString, max: 4 });
const prisma = new PrismaClient({ adapter });
import locations from '../data/algeria-2026.json';


async function main() {
  for (const wilaya of locations) {
    await prisma.wilaya.upsert({
      where: { code: wilaya.code },
      update: { nameFr: wilaya.nameFr, nameAr: wilaya.nameAr },
      create: { code: wilaya.code, nameFr: wilaya.nameFr, nameAr: wilaya.nameAr },
    });
  }

  const municipalities = locations.flatMap((wilaya) =>
    wilaya.municipalities.map((municipality) => ({
      code: municipality.code,
      nameFr: municipality.nameFr,
      nameAr: municipality.nameAr,
      wilayaCode: wilaya.code,
    })),
  );

  for (let offset = 0; offset < municipalities.length; offset += 500) {
    await prisma.municipality.createMany({
      data: municipalities.slice(offset, offset + 500),
      skipDuplicates: true,
    });
  }

  const [wilayasCount, municipalitiesCount] = await Promise.all([
    prisma.wilaya.count(),
    prisma.municipality.count(),
  ]);
  if (wilayasCount < 69 || municipalitiesCount < 1541) {
    throw new Error(`Geography seed incomplete: ${wilayasCount} wilayas, ${municipalitiesCount} municipalities`);
  }
  console.info(`Algerian geography ready: ${wilayasCount} wilayas, ${municipalitiesCount} municipalities.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
