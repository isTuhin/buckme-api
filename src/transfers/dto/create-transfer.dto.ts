import { IsInt, IsOptional, IsString, Length, Min, ValidateIf } from 'class-validator';

export class CreateTransferDto {
  @ValidateIf((o: CreateTransferDto) => !o.toUserId)
  @IsString()
  toPhone?: string;

  @ValidateIf((o: CreateTransferDto) => !o.toPhone)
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
  @Length(4, 6)
  pin!: string;
}
