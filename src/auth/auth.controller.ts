import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import {
  ChangePhoneDto,
  ChangePinDto,
  RefreshTokenDto,
  RequestOtpDto,
  RequestPhoneChangeDto,
  SetPinDto,
  VerifyOtpDto,
  VerifyPinDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { AuthUser } from './auth-user';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('otp/request')
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto.phone);
  }

  @Post('otp/verify')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto.phone, dto.code);
  }

  @Post('token/refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    if (!dto.refreshToken) {
      throw new BadRequestException('refreshToken required');
    }
    return this.auth.refresh(dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  logout(@CurrentUser() user: AuthUser, @Body() dto: RefreshTokenDto) {
    return this.auth.logout(user.id, dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Post('pin')
  setPin(@CurrentUser() user: AuthUser, @Body() dto: SetPinDto) {
    return this.auth.setPin(user.id, dto.pin);
  }

  @UseGuards(JwtAuthGuard)
  @Post('pin/change')
  changePin(@CurrentUser() user: AuthUser, @Body() dto: ChangePinDto) {
    return this.auth.changePin(user.id, dto.currentPin, dto.newPin);
  }

  @UseGuards(JwtAuthGuard)
  @Post('pin/verify')
  verifyPin(@CurrentUser() user: AuthUser, @Body() dto: VerifyPinDto) {
    return this.auth.verifyPin(user.id, dto.pin);
  }

  @UseGuards(JwtAuthGuard)
  @Post('phone/otp/request')
  requestPhoneChange(
    @CurrentUser() user: AuthUser,
    @Body() dto: RequestPhoneChangeDto,
  ) {
    return this.auth.requestPhoneChangeOtp(user.id, dto.newPhone);
  }

  @UseGuards(JwtAuthGuard)
  @Post('phone/change')
  changePhone(@CurrentUser() user: AuthUser, @Body() dto: ChangePhoneDto) {
    return this.auth.changePhone(user.id, dto.newPhone, dto.code);
  }
}
