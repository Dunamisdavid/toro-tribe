-- CreateEnum
CREATE TYPE "WalletKind" AS ENUM ('BROWSER', 'TORONET');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastSignInAt" TIMESTAMP(3),
ADD COLUMN     "walletKind" "WalletKind";
