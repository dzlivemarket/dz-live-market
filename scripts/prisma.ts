import { PrismaClient } from '../src/generated/prisma-node/client';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required for Node.js integration tests.');

const adapter = new PrismaPg({ connectionString, max: 4 });
export const prisma = new PrismaClient({ adapter });
