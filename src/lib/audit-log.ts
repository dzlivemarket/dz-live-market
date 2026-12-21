import type { prisma } from '@/lib/prisma';

type AuditDb = Pick<typeof prisma, 'auditLog'>;

export type AuditEventInput = {
  actorId: string;
  actorRole: 'ADMIN' | 'MODERATOR' | 'SELLER';
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
};

export async function writeAuditEvent(db: AuditDb, event: AuditEventInput) {
  await db.auditLog.create({
    data: {
      actorId: event.actorId,
      actorRole: event.actorRole,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId ?? null,
      ...(event.metadata ? { metadata: event.metadata } : {}),
    },
  });
}
