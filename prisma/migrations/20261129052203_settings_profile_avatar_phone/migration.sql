-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('login', 'phone_change');

-- AlterTable
ALTER TABLE "OtpChallenge" ADD COLUMN     "purpose" "OtpPurpose" NOT NULL DEFAULT 'login',
ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatarBytes" BYTEA,
ADD COLUMN     "avatarMime" TEXT;

-- CreateIndex
CREATE INDEX "OtpChallenge_userId_purpose_idx" ON "OtpChallenge"("userId", "purpose");

-- AddForeignKey
ALTER TABLE "OtpChallenge" ADD CONSTRAINT "OtpChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
