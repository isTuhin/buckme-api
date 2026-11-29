import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toE164Bd } from '../common/phone.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(userId: string, q: string) {
    const query = q.trim();
    if (!query) {
      return { users: [], transactions: [] };
    }

    let phoneE164: string | undefined;
    try {
      phoneE164 = toE164Bd(query);
    } catch {
      phoneE164 = undefined;
    }

    const users = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        OR: [
          { displayName: { contains: query, mode: 'insensitive' } },
          ...(phoneE164 ? [{ phoneE164 }] : []),
          { phoneE164: { contains: query.replace(/^\+/, '') } },
        ],
      },
      take: 10,
      select: {
        id: true,
        phoneE164: true,
        displayName: true,
      },
    });

    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) {
      return { users, transactions: [] };
    }

    const transferWhere: Prisma.TransferWhereInput = {
      AND: [
        {
          OR: [{ fromWalletId: wallet.id }, { toWalletId: wallet.id }],
        },
        {
          OR: [
            { note: { contains: query, mode: 'insensitive' } },
            {
              toWallet: {
                user: {
                  OR: [
                    {
                      displayName: { contains: query, mode: 'insensitive' },
                    },
                    { phoneE164: { contains: query.replace(/^\+/, '') } },
                  ],
                },
              },
            },
            {
              fromWallet: {
                user: {
                  OR: [
                    {
                      displayName: { contains: query, mode: 'insensitive' },
                    },
                    { phoneE164: { contains: query.replace(/^\+/, '') } },
                  ],
                },
              },
            },
          ],
        },
      ],
    };

    const transfers = await this.prisma.transfer.findMany({
      where: transferWhere,
      take: 10,
      orderBy: { createdAt: 'desc' },
      include: {
        fromWallet: {
          include: {
            user: {
              select: { id: true, phoneE164: true, displayName: true },
            },
          },
        },
        toWallet: {
          include: {
            user: {
              select: { id: true, phoneE164: true, displayName: true },
            },
          },
        },
      },
    });

    const transactions = transfers.map((t) => {
      const direction = t.fromWalletId === wallet.id ? 'sent' : 'received';
      return {
        id: t.id,
        direction,
        amountMinor: t.amountMinor.toString(),
        note: t.note,
        createdAt: t.createdAt.toISOString(),
        counterparty:
          direction === 'sent' ? t.toWallet.user : t.fromWallet.user,
      };
    });

    return { users, transactions };
  }
}
