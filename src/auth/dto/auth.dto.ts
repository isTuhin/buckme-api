import { IsOptional, IsString, Length, Matches } from 'class-validator';

export class RequestOtpDto {
  @IsString()
  @Matches(/^(\+?8801|01)[3-9]\d{8}$/, {
    message: 'phone must be a valid BD mobile number',
  })
  phone!: string;
}

export class VerifyOtpDto {
  @IsString()
  @Matches(/^(\+?8801|01)[3-9]\d{8}$/, {
    message: 'phone must be a valid BD mobile number',
  })
  phone!: string;

  @IsString()
  @Length(4, 8)
  code!: string;
}

export class RefreshTokenDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class SetPinDto {
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'pin must be 4–6 digits' })
  pin!: string;
}

export class ChangePinDto {
  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'currentPin must be 4–6 digits' })
  currentPin!: string;

  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'newPin must be 4–6 digits' })
  newPin!: string;
}

export class VerifyPinDto {
  @IsString()
  @Matches(/^\d{4,6}$/)
  pin!: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(1, 80)
  displayName?: string;
}

export class RequestPhoneChangeDto {
  @IsString()
  @Matches(/^(\+?8801|01)[3-9]\d{8}$/, {
    message: 'phone must be a valid BD mobile number',
  })
  newPhone!: string;
}

export class ChangePhoneDto {
  @IsString()
  @Matches(/^(\+?8801|01)[3-9]\d{8}$/, {
    message: 'phone must be a valid BD mobile number',
  })
  newPhone!: string;

  @IsString()
  @Length(4, 8)
  code!: string;
}
