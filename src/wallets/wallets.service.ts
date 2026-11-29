import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { isLikelyBdMobile, toE164Bd } from '../common/phone.util';
import { PrismaService } from '../prisma/prisma.service';

const DAILY_CASH_OUT_LIMIT_UNVERIFIED = 50_000_00n; // ৳50,000 in poisha
const DAILY_CASH_OUT_LIMIT_VERIFIED = 200_000_00n;

@Injectable()
export class WalletsService {
  constructor(private readonly prisma: PrismaService) {}

  async createForUser(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.create({
        data: {
          userId,
          currency: 'BDT',
          cachedBalanceMinor: 0n,
        },
      });
      await tx.ledgerAccount.create({
        data: { walletId: wallet.id, type: 'available' },
      });
      return wallet;
    });
  }

  async getForUser(userId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            id: true,
            phoneE164: true,
            displayName: true,
          },
        },
      },
    });
    if (!wallet) {
      throw new NotFoundException('Wallet not found');
    }
    return {
      id: wallet.id,
      currency: wallet.currency,
      status: wallet.status,
      balanceMinor: wallet.cachedBalanceMinor.toString(),
      user: wallet.user,
    };
  }

  /** Dev helper: credit wallet via ledger (cash_in stub). */
  async cashInStub(userId: string, amountMinor: bigint) {
    const wallet = await this.prisma.wallet.findUniqueOrThrow({
      where: { userId },
      include: { ledgerAccounts: true },
    });
    const account = wallet.ledgerAccounts.find((a) => a.type === 'available');
    if (!account) {
      throw new NotFoundException('Ledger account missing');
    }

    await this.prisma.$transaction(async (tx) => {
      const journal = await tx.journalEntry.create({
        data: { type: 'cash_in' },
      });
      await tx.ledgerLine.create({
        data: {
          journalId: journal.id,
          accountId: account.id,
          direction: 'credit',
          amountMinor,
          currency: wallet.currency,
        },
      });
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { cachedBalanceMinor: { increment: amountMinor } },
      });
    });

    return this.getForUser(userId);
  }

  async cashOut(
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
      throw new BadRequestException('Set a PIN before withdrawing');
    }
    const pinOk = await bcrypt.compare(input.pin, sender.pinHash);
    if (!pinOk) {
      throw new UnauthorizedException('Invalid PIN');
    }
    if (!sender.wallet || sender.wallet.status !== 'active') {
      throw new BadRequestException('Wallet unavailable');
    }

    const existing = await this.prisma.cashOut.findUnique({
      where: {
        fromWalletId_idempotencyKey: {
          fromWalletId: sender.wallet.id,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existing) {
      return this.toCashOutDto(existing.id);
    }

    let agentUser =
      input.toUserId != null
        ? await this.prisma.user.findUnique({
            where: { id: input.toUserId },
            include: { wallet: { include: { ledgerAccounts: true } } },
          })
        : null;

    if (!agentUser && input.toPhone) {
      if (!isLikelyBdMobile(input.toPhone)) {
        throw new BadRequestException('Invalid Bangladesh phone number');
      }
      let phoneE164: string;
      try {
        phoneE164 = toE164Bd(input.toPhone);
      } catch {
        throw new BadRequestException('Invalid Bangladesh phone number');
      }
      agentUser = await this.prisma.user.findUnique({
        where: { phoneE164 },
        include: { wallet: { include: { ledgerAccounts: true } } },
      });
    }

    if (!agentUser?.wallet) {
      throw new NotFoundException('Agent not found on BuckMe');
    }
    if (agentUser.id === fromUserId) {
      throw new BadRequestException('Cannot cash out to yourself');
    }
    if (agentUser.wallet.status !== 'active') {
      throw new BadRequestException('Agent wallet unavailable');
    }

    const feeMinor = 0n;
    const totalDebit = input.amountMinor + feeMinor;
    if (sender.wallet.cachedBalanceMinor < totalDebit) {
      throw new BadRequestException('Insufficient balance');
    }

    await this.assertDailyCashOutLimit(
      sender.wallet.id,
      sender.kycStatus,
      totalDebit,
    );

    const fromAccount = sender.wallet.ledgerAccounts.find(
      (a) => a.type === 'available',
    );
    const toAccount = agentUser.wallet.ledgerAccounts.find(
      (a) => a.type === 'available',
    );
    if (!fromAccount || !toAccount) {
      throw new BadRequestException('Ledger accounts missing');
    }

    const cashOutId = await this.prisma.$transaction(async (tx) => {
      const cashOut = await tx.cashOut.create({
        data: {
          fromWalletId: sender.wallet!.id,
          toWalletId: agentUser!.wallet!.id,
          amountMinor: input.amountMinor,
          feeMinor,
          note: input.note,
          status: 'completed',
          idempotencyKey: input.idempotencyKey,
        },
      });

      const journal = await tx.journalEntry.create({
        data: {
          cashOutId: cashOut.id,
          type: 'cash_out',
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
        where: { id: agentUser!.wallet!.id },
        data: { cachedBalanceMinor: { increment: input.amountMinor } },
      });

      return cashOut.id;
    });

    return this.toCashOutDto(cashOutId);
  }

  async toCashOutDto(id: string) {
    const c = await this.prisma.cashOut.findUniqueOrThrow({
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
      id: c.id,
      type: 'cash_out',
      status: c.status,
      amountMinor: c.amountMinor.toString(),
      feeMinor: c.feeMinor.toString(),
      currency: 'BDT',
      note: c.note,
      createdAt: c.createdAt.toISOString(),
      from: c.fromWallet.user,
      to: c.toWallet.user,
    };
  }

  private async assertDailyCashOutLimit(
    walletId: string,
    kycStatus: string,
    additional: bigint,
  ) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const withdrawn = await this.prisma.cashOut.aggregate({
      where: {
        fromWalletId: walletId,
        status: 'completed',
        createdAt: { gte: start },
      },
      _sum: { amountMinor: true },
    });
    const used = withdrawn._sum.amountMinor ?? 0n;
    const limit =
      kycStatus === 'verified'
        ? DAILY_CASH_OUT_LIMIT_VERIFIED
        : DAILY_CASH_OUT_LIMIT_UNVERIFIED;
    if (used + additional > limit) {
      throw new BadRequestException('Daily cash-out limit exceeded');
    }
  }
}
