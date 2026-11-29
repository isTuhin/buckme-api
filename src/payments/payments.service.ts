import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  async createRequest(
    userId: string,
    input: { amountMinor?: bigint; note?: string },
  ) {
    const req = await this.prisma.paymentRequest.create({
      data: {
        requesterId: userId,
        amountMinor: input.amountMinor,
        note: input.note,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const payload = this.buildQrPayload({
      userId: user.id,
      phoneE164: user.phoneE164,
      displayName: user.displayName,
      amountMinor: input.amountMinor?.toString(),
      requestId: req.id,
      note: input.note,
    });
    return {
      id: req.id,
      status: req.status,
      amountMinor: req.amountMinor?.toString() ?? null,
      note: req.note,
      expiresAt: req.expiresAt?.toISOString() ?? null,
      qrPayload: payload,
    };
  }

  async myQr(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    return {
      qrPayload: this.buildQrPayload({
        userId: user.id,
        phoneE164: user.phoneE164,
        displayName: user.displayName,
      }),
    };
  }

  private buildQrPayload(data: {
    userId: string;
    phoneE164: string;
    displayName: string | null;
    amountMinor?: string;
    requestId?: string;
    note?: string;
  }) {
    return JSON.stringify({
      v: 1,
      app: 'buckme',
      userId: data.userId,
      phone: data.phoneE164,
      name: data.displayName,
      amountMinor: data.amountMinor,
      requestId: data.requestId,
      note: data.note,
    });
  }
}
