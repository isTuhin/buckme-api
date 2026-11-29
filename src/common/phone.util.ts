/** Normalize BD local numbers (01XXXXXXXXX) and E.164 (+8801…) to E.164. */
export function toE164Bd(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '').trim();
  if (digits.startsWith('+880') && digits.length === 14) {
    return digits;
  }
  if (digits.startsWith('880') && digits.length === 13) {
    return `+${digits}`;
  }
  if (digits.startsWith('01') && digits.length === 11) {
    return `+880${digits.slice(1)}`;
  }
  if (digits.startsWith('+') && digits.length >= 10) {
    return digits;
  }
  throw new Error('Invalid Bangladesh phone number');
}

export function isLikelyBdMobile(phone: string): boolean {
  try {
    const e164 = toE164Bd(phone);
    return /^\+8801[3-9]\d{8}$/.test(e164);
  } catch {
    return false;
  }
}
