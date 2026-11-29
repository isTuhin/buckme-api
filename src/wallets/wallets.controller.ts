import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsInt, Min } from 'class-validator';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/auth-user';
import { CreateCashOutDto } from './dto/create-cash-out.dto';
import { WalletsService } from './wallets.service';

class CashInStubDto {
  @IsInt()
  @Min(1)
  amountMinor!: number;
}

@Controller()
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @UseGuards(JwtAuthGuard)
  @Get('wallet')
  getWallet(@CurrentUser() user: AuthUser) {
    return this.wallets.getForUser(user.id);
  }

  /** Stub cash-in for local/demo until a real rail exists. */
  @UseGuards(JwtAuthGuard)
  @Post('wallet/cash-in')
  cashIn(@CurrentUser() user: AuthUser, @Body() dto: CashInStubDto) {
    return this.wallets.cashInStub(user.id, BigInt(dto.amountMinor));
  }

  @UseGuards(JwtAuthGuard)
  @Post('wallet/cash-out')
  cashOut(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCashOutDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new BadRequestException('Idempotency-Key header required');
    }
    return this.wallets.cashOut(user.id, {
      toPhone: dto.toPhone,
      toUserId: dto.toUserId,
      amountMinor: BigInt(dto.amountMinor),
      note: dto.note,
      pin: dto.pin,
      idempotencyKey: idempotencyKey.trim(),
    });
  }
}
