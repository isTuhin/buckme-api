/** Runtime class so Nest emitDecoratorMetadata can reference the type. */
export class AuthUser {
  id!: string;
  phoneE164!: string;
  displayName!: string | null;
  countryCode!: string;
  kycStatus!: string;
  pinHash!: string | null;
  avatarMime!: string | null;
  avatarBytes!: Buffer | Uint8Array | null;
}
