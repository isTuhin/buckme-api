import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OtpPurpose } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomInt } from 'crypto';
import { toE164Bd } from '../common/phone.util';
import { PrismaService } from '../prisma/prisma.service';
import { WalletsService } from '../wallets/wallets.service';
import { SmsOtpProvider } from './otp.provider';

type UserRow = {
  id: string;
  phoneE164: string;
  displayName: string | null;
  countryCode: string;
  kycStatus: string;
  pinHash: string | null;
  avatarMime?: string | null;
  avatarBytes?: Buffer | Uint8Array | null;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly otpProvider: SmsOtpProvider,
    private readonly wallets: WalletsService,
  ) {}

  async requestOtp(phoneRaw: string) {
    const phoneE164 = toE164Bd(phoneRaw);
    const code =
      process.env.OTP_DEV_CODE?.trim() ||
      randomInt(100000, 999999).toString();
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.otpChallenge.create({
      data: {
        phoneE164,
        codeHash,
        expiresAt,
        purpose: OtpPurpose.login,
      },
    });
    await this.otpProvider.sendOtp(phoneE164, code);

    return {
      ok: true,
      phoneE164,
      expiresInSeconds: 300,
      // Exposed only in non-production for Flutter simulator testing.
      ...(process.env.NODE_ENV !== 'production' ? { devCode: code } : {}),
    };
  }

  async verifyOtp(phoneRaw: string, code: string) {
    const phoneE164 = toE164Bd(phoneRaw);
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: {
        phoneE164,
        consumedAt: null,
        purpose: OtpPurpose.login,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) {
      throw new UnauthorizedException('OTP expired or not found');
    }
    if (challenge.attempts >= 5) {
      throw new UnauthorizedException('Too many OTP attempts');
    }

    const ok = await bcrypt.compare(code, challenge.codeHash);
    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: {
        attempts: { increment: 1 },
        ...(ok ? { consumedAt: new Date() } : {}),
      },
    });
    if (!ok) {
      throw new UnauthorizedException('Invalid OTP');
    }

    let user = await this.prisma.user.findUnique({ where: { phoneE164 } });
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          phoneE164,
          displayName: `User ${phoneE164.slice(-4)}`,
          countryCode: 'BD',
        },
      });
      await this.wallets.createForUser(user.id);
    }

    return this.issueTokens(user.id, user.phoneE164, user);
  }

  async refresh(refreshToken: string) {
    let payload: { sub: string; phone: string };
    try {
      payload = await this.jwt.verifyAsync(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET ?? 'buckme-dev-refresh-secret',
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findFirst({
      where: {
        userId: payload.sub,
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!stored) {
      throw new UnauthorizedException('Refresh token revoked or expired');
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: payload.sub },
    });
    return this.issueTokens(user.id, user.phoneE164, user);
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { userId, tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async setPin(userId: string, pin: string) {
    const pinHash = await bcrypt.hash(pin, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash },
    });
    return { ok: true, hasPin: true };
  }

  async changePin(userId: string, currentPin: string, newPin: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (!user.pinHash) {
      throw new BadRequestException('PIN not set');
    }
    const ok = await bcrypt.compare(currentPin, user.pinHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid current PIN');
    }
    if (currentPin === newPin) {
      throw new BadRequestException('New PIN must be different');
    }
    const pinHash = await bcrypt.hash(newPin, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash },
    });
    return { ok: true, hasPin: true };
  }

  async verifyPin(userId: string, pin: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (!user.pinHash) {
      throw new BadRequestException('PIN not set');
    }
    const ok = await bcrypt.compare(pin, user.pinHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid PIN');
    }
    const confirmToken = await this.jwt.signAsync(
      { sub: userId, purpose: 'transfer' },
      {
        secret: process.env.JWT_ACCESS_SECRET ?? 'buckme-dev-access-secret',
        expiresIn: 120,
      },
    );
    return { ok: true, confirmToken };
  }

  async requestPhoneChangeOtp(userId: string, newPhoneRaw: string) {
    const newPhone = toE164Bd(newPhoneRaw);
    const existing = await this.prisma.user.findUnique({
      where: { phoneE164: newPhone },
    });
    if (existing) {
      if (existing.id === userId) {
        throw new BadRequestException('That is already your phone number');
      }
      throw new ConflictException('Phone number already in use');
    }

    const code =
      process.env.OTP_DEV_CODE?.trim() ||
      randomInt(100000, 999999).toString();
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.otpChallenge.create({
      data: {
        phoneE164: newPhone,
        codeHash,
        expiresAt,
        purpose: OtpPurpose.phone_change,
        userId,
      },
    });
    await this.otpProvider.sendOtp(newPhone, code);

    return {
      ok: true,
      phoneE164: newPhone,
      expiresInSeconds: 300,
      ...(process.env.NODE_ENV !== 'production' ? { devCode: code } : {}),
    };
  }

  async changePhone(userId: string, newPhoneRaw: string, code: string) {
    const newPhone = toE164Bd(newPhoneRaw);
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: {
        phoneE164: newPhone,
        userId,
        purpose: OtpPurpose.phone_change,
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) {
      throw new UnauthorizedException('OTP expired or not found');
    }
    if (challenge.attempts >= 5) {
      throw new UnauthorizedException('Too many OTP attempts');
    }

    const ok = await bcrypt.compare(code, challenge.codeHash);
    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: {
        attempts: { increment: 1 },
        ...(ok ? { consumedAt: new Date() } : {}),
      },
    });
    if (!ok) {
      throw new UnauthorizedException('Invalid OTP');
    }

    const taken = await this.prisma.user.findUnique({
      where: { phoneE164: newPhone },
    });
    if (taken && taken.id !== userId) {
      throw new ConflictException('Phone number already in use');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { phoneE164: newPhone },
    });

    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return serializeUser(updated);
  }

  private async issueTokens(userId: string, phone: string, user: UserRow) {
    const accessToken = await this.jwt.signAsync(
      { sub: userId, phone },
      {
        secret: process.env.JWT_ACCESS_SECRET ?? 'buckme-dev-access-secret',
        expiresIn: 60 * 15,
      },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: userId, phone },
      {
        secret: process.env.JWT_REFRESH_SECRET ?? 'buckme-dev-refresh-secret',
        expiresIn: 60 * 60 * 24 * 30,
      },
    );

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      user: serializeUser(user),
    };
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function serializeUser(user: {
  id: string;
  phoneE164: string;
  displayName: string | null;
  countryCode: string;
  kycStatus: string;
  pinHash: string | null;
  avatarBytes?: Buffer | Uint8Array | null;
  avatarMime?: string | null;
}) {
  const hasBytes =
    user.avatarBytes != null &&
    (user.avatarBytes as { length?: number }).length != null
      ? (user.avatarBytes as { length: number }).length > 0
      : false;
  // Prefer mime (JWT path skips loading bytes); bytes confirm when present.
  const hasAvatar = Boolean(user.avatarMime) && (user.avatarBytes == null || hasBytes);
  return {
    id: user.id,
    phoneE164: user.phoneE164,
    displayName: user.displayName,
    countryCode: user.countryCode,
    kycStatus: user.kycStatus,
    hasPin: Boolean(user.pinHash),
    avatarUrl: hasAvatar ? `/avatars/${user.id}` : null,
  };
}
