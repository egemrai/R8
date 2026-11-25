-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('comment_created', 'comment_liked', 'comment_disliked', 'reply_created', 'reply_liked', 'reply_disliked', 'rating');

-- CreateEnum
CREATE TYPE "NotificationTargetType" AS ENUM ('post', 'comment', 'conversation');

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "targetType" "NotificationTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "senderId" TEXT,
    "receiverId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_receiverId_createdAt_id_idx" ON "Notification"("receiverId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Notification_receiverId_readAt_idx" ON "Notification"("receiverId", "readAt");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
