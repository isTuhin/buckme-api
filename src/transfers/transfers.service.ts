import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { toE164Bd } from '../common/phone.util';
import { PrismaService } from '../prisma/prisma.service';

const DAILY_SEND_LIMIT_UNVERIFIED = 50_000_00n; // ৳50,000 in poisha
const DAILY_SEND_LIMIT_VERIFIED = 200_000_00n;

@Injectable()
export class TransfersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    fromUserId: string,
    input: {
      toPhone?: string;
      toUserId?: string;
      amountMinor: bigint;
      note?: string;
      pin: string;
      idempotencyKey: string;
    },
  ) {
    if (!input.toPhone && !input.toUserId) {
      throw new BadRequestException('toPhone or toUserId required');
    }

    const sender = await this.prisma.user.findUniqueOrThrow({
      where: { id: fromUserId },
      include: {
        wallet: { include: { ledgerAccounts: true } },
      },
    });
    if (!sender.pinHash) {
      throw new BadRequestException('Set a PIN before sending money');
    }
    const pinOk = await bcrypt.compare(input.pin, sender.pinHash);
    if (!pinOk) {
      throw new UnauthorizedException('Invalid PIN');
    }
    if (!sender.wallet || sender.wallet.status !== 'active') {
      throw new BadRequestException('Sender wallet unavailable');
    }

    const existing = await this.prisma.transfer.findUnique({
      where: {
        fromWalletId_idempotencyKey: {
          fromWalletId: sender.wallet.id,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existing) {
      return this.toTransferDto(existing.id);
    }

    let receiverUser =
      input.toUserId != null
        ? await this.prisma.user.findUnique({
            where: { id: input.toUserId },
            include: { wallet: { include: { ledgerAccounts: true } } },
          })
        : null;
    if (!receiverUser && input.toPhone) {
      const phoneE164 = toE164Bd(input.toPhone);
      receiverUser = await this.prisma.user.findUnique({
        where: { phoneE164 },
        include: { wallet: { include: { ledgerAccounts: true } } },
      });
    }
    if (!receiverUser?.wallet) {
      throw new NotFoundException('Recipient not found on BuckMe');
    }
    if (receiverUser.id === fromUserId) {
      throw new BadRequestException('Cannot send to yourself');
    }
    if (receiverUser.wallet.status !== 'active') {
      throw new BadRequestException('Recipient wallet unavailable');
    }

    const feeMinor = 0n;
    const totalDebit = input.amountMinor + feeMinor;
    if (sender.wallet.cachedBalanceMinor < totalDebit) {
      throw new BadRequestException('Insufficient balance');
    }

    await this.assertDailyLimit(sender.wallet.id, sender.kycStatus, totalDebit);

    const fromAccount = sender.wallet.ledgerAccounts.find(
      (a) => a.type === 'available',
    );
    const toAccount = receiverUser.wallet.ledgerAccounts.find(
      (a) => a.type === 'available',
    );
    if (!fromAccount || !toAccount) {
      throw new BadRequestException('Ledger accounts missing');
    }

    const transferId = await this.prisma.$transaction(async (tx) => {
      const transfer = await tx.transfer.create({
        data: {
          fromWalletId: sender.wallet!.id,
          toWalletId: receiverUser!.wallet!.id,
          amountMinor: input.amountMinor,
          feeMinor,
          note: input.note,
          status: 'completed',
          idempotencyKey: input.idempotencyKey,
        },
      });

      const journal = await tx.journalEntry.create({
        data: {
          transferId: transfer.id,
          type: 'transfer',
        },
      });

      await tx.ledgerLine.createMany({
        data: [
          {
            journalId: journal.id,
            accountId: fromAccount.id,
            direction: 'debit',
            amountMinor: totalDebit,
            currency: 'BDT',
          },
          {
            journalId: journal.id,
            accountId: toAccount.id,
            direction: 'credit',
            amountMinor: input.amountMinor,
            currency: 'BDT',
          },
        ],
      });

      await tx.wallet.update({
        where: { id: sender.wallet!.id },
        data: { cachedBalanceMinor: { decrement: totalDebit } },
      });
      await tx.wallet.update({
        where: { id: receiverUser!.wallet!.id },
        data: { cachedBalanceMinor: { increment: input.amountMinor } },
      });

      return transfer.id;
    });

    return this.toTransferDto(transferId);
  }

  async toTransferDto(id: string) {
    const t = await this.prisma.transfer.findUniqueOrThrow({
      where: { id },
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
    return {
      id: t.id,
      type: 'transfer',
      status: t.status,
      amountMinor: t.amountMinor.toString(),
      feeMinor: t.feeMinor.toString(),
      currency: 'BDT',
      note: t.note,
      createdAt: t.createdAt.toISOString(),
      from: t.fromWallet.user,
      to: t.toWallet.user,
    };
  }

  private async assertDailyLimit(
    walletId: string,
    kycStatus: string,
    additional: bigint,
  ) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const sent = await this.prisma.transfer.aggregate({
      where: {
        fromWalletId: walletId,
        status: 'completed',
        createdAt: { gte: start },
      },
      _sum: { amountMinor: true },
    });
    const used = sent._sum.amountMinor ?? 0n;
    const limit =
      kycStatus === 'verified'
        ? DAILY_SEND_LIMIT_VERIFIED
        : DAILY_SEND_LIMIT_UNVERIFIED;
    if (used + additional > limit) {
      throw new BadRequestException('Daily send limit exceeded');
    }
  }
}
