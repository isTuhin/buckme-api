import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TransfersService } from '../transfers/transfers.service';

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransfersService,
  ) {}

  async list(
    userId: string,
    opts: { cursor?: string; type?: string; take?: number },
  ) {
    const wallet = await this.prisma.wallet.findUniqueOrThrow({
      where: { userId },
    });
    const take = Math.min(opts.take ?? 20, 50);

    const where = {
      OR: [{ fromWalletId: wallet.id }, { toWalletId: wallet.id }],
      ...(opts.cursor ? { createdAt: { lt: new Date(opts.cursor) } } : {}),
    };

    const rows = await this.prisma.transfer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      include: {
        fromWallet: {
          include: {
            user: { select: { id: true, phoneE164: true, displayName: true } },
          },
        },
        toWallet: {
          include: {
            user: { select: { id: true, phoneE164: true, displayName: true } },
          },
        },
      },
    });

    const hasMore = rows.length > take;
    const items = (hasMore ? rows.slice(0, take) : rows).map((t) => {
      const direction = t.fromWalletId === wallet.id ? 'sent' : 'received';
      const counterparty =
        direction === 'sent' ? t.toWallet.user : t.fromWallet.user;
      return {
        id: t.id,
        type: 'transfer',
        direction,
        status: t.status,
        amountMinor: t.amountMinor.toString(),
        feeMinor: t.feeMinor.toString(),
        currency: 'BDT',
        note: t.note,
        createdAt: t.createdAt.toISOString(),
        counterparty,
      };
    });

    const filtered =
      opts.type === 'sent' || opts.type === 'received'
        ? items.filter((i) => i.direction === opts.type)
        : items;

    return {
      items: filtered,
      nextCursor: hasMore
        ? rows[take - 1]?.createdAt.toISOString()
        : null,
    };
  }

  async getOne(userId: string, id: string) {
    const wallet = await this.prisma.wallet.findUniqueOrThrow({
      where: { userId },
    });
    const t = await this.prisma.transfer.findFirst({
      where: {
        id,
        OR: [{ fromWalletId: wallet.id }, { toWalletId: wallet.id }],
      },
    });
    if (!t) {
      throw new NotFoundException('Transaction not found');
    }
    const dto = await this.transfers.toTransferDto(id);
    return {
      ...dto,
      direction: t.fromWalletId === wallet.id ? 'sent' : 'received',
    };
  }
}
