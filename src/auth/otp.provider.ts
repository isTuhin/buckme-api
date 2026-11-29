import { Injectable, Logger } from '@nestjs/common';

export abstract class SmsOtpProvider {
  abstract sendOtp(phoneE164: string, code: string): Promise<void>;
}

/** Dev/mock provider — logs OTP; uses fixed code when OTP_DEV_CODE is set. */
@Injectable()
export class ConsoleSmsOtpProvider extends SmsOtpProvider {
  private readonly logger = new Logger(ConsoleSmsOtpProvider.name);

  async sendOtp(phoneE164: string, code: string): Promise<void> {
    this.logger.log(`[mock SMS] OTP for ${phoneE164}: ${code}`);
  }
}
