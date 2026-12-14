-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "imagePublicId" TEXT,
ADD COLUMN     "imageUrl" TEXT,
ALTER COLUMN "content" SET DEFAULT '';
