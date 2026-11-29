import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Length, Min } from 'class-validator';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PaymentsService } from './payments.service';
import { AuthUser } from '../auth/auth-user';

class CreatePaymentRequestDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  amountMinor?: number;

  @IsOptional()
  @IsString()
  @Length(0, 140)
  note?: string;
}

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('requests')
  createRequest(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePaymentRequestDto,
  ) {
    return this.payments.createRequest(user.id, {
      amountMinor:
        dto.amountMinor != null ? BigInt(dto.amountMinor) : undefined,
      note: dto.note,
    });
  }

  @Get('qr/me')
  myQr(@CurrentUser() user: AuthUser) {
    return this.payments.myQr(user.id);
  }
}
