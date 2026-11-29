export function toMinorString(amount: bigint): string {
  return amount.toString();
}

export function parseMinor(value: string | number | bigint): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error('amountMinor must be a non-negative integer');
    }
    return BigInt(value);
  }
  if (!/^\d+$/.test(value)) {
    throw new Error('amountMinor must be a non-negative integer string');
  }
  return BigInt(value);
}
