import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateCashOutDto {
  @ValidateIf((o: CreateCashOutDto) => !o.toUserId)
  @IsString()
  toPhone?: string;

  @ValidateIf((o: CreateCashOutDto) => !o.toPhone)
  @IsString()
  toUserId?: string;

  @IsInt()
  @Min(1)
  amountMinor!: number;

  @IsOptional()
  @IsString()
  @Length(0, 140)
  note?: string;

  @IsString()
  @Matches(/^\d{4,6}$/, { message: 'pin must be 4–6 digits' })
  pin!: string;
}
