# buckme-api

NestJS + Prisma + PostgreSQL backend for BuckMe (Bangladesh MFS wallet).

## Quick start

```bash
# Postgres must be running (Homebrew postgresql@16 or Docker)
# DATABASE_URL in .env — default: postgresql://buckme:buckme@localhost:5432/buckme

npx prisma migrate dev
npm run start:dev
```

Health: `GET http://localhost:3000/health`

Dev OTP code defaults to `123456` (`OTP_DEV_CODE`).

## Main routes

- `POST /auth/otp/request` `{ phone }`
- `POST /auth/otp/verify` `{ phone, code }`
- `POST /auth/pin` / `POST /auth/pin/verify`
- `GET /me` `PATCH /me`
- `GET /wallet` `POST /wallet/cash-in` (stub)
- `POST /transfers` + `Idempotency-Key` header
- `GET /transactions` `GET /transactions/:id`
- `POST /payments/requests` `GET /payments/qr/me`
- `GET /search?q=`
