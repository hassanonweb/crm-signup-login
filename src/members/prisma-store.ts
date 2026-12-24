import { Prisma, PrismaClient } from '@prisma/client';

import { DuplicateMemberError, type Store } from './store.js';

const UNIQUE_VIOLATION = 'P2002';

export function createPrismaStore(prisma: PrismaClient = new PrismaClient()): Store {
  return {
    members: {
      findByEmail: (email) => prisma.member.findUnique({ where: { email } }),
      findById: (id) => prisma.member.findUnique({ where: { id } }),
      async create(data) {
        try {
          return await prisma.member.create({ data });
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === UNIQUE_VIOLATION
          ) {
            throw new DuplicateMemberError();
          }
          throw error;
        }
      },
      async updatePassword(id, passwordHash) {
        await prisma.member.update({ where: { id }, data: { passwordHash } });
      },
      async updateMembershipStatus(id, membershipStatus) {
        await prisma.member.update({ where: { id }, data: { membershipStatus } });
      },
    },

    sessions: {
      async create(data) {
        await prisma.session.create({ data });
      },
      async findMember(tokenHash, now) {
        const session = await prisma.session.findUnique({
          where: { tokenHash },
          include: { member: true },
        });
        if (!session || session.expiresAt <= now) return null;
        return session.member;
      },
      async delete(tokenHash) {
        await prisma.session.deleteMany({ where: { tokenHash } });
      },
      async deleteAllForMember(memberId) {
        await prisma.session.deleteMany({ where: { memberId } });
      },
    },

    resetTokens: {
      async create(data) {
        await prisma.passwordResetToken.create({ data });
      },
      async consume(tokenHash, now) {
        // A conditional update is atomic in Postgres: of two concurrent redemptions,
        // only one sees count === 1.
        const { count } = await prisma.passwordResetToken.updateMany({
          where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (count !== 1) return null;
        const token = await prisma.passwordResetToken.findUnique({
          where: { tokenHash },
          select: { memberId: true },
        });
        return token?.memberId ?? null;
      },
      async invalidateAllForMember(memberId, now) {
        await prisma.passwordResetToken.updateMany({
          where: { memberId, usedAt: null },
          data: { usedAt: now },
        });
      },
    },

    close: () => prisma.$disconnect(),
  };
}
