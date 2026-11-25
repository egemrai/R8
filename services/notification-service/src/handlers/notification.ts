import { prisma } from "../lib/prisma.js"
import { notificationMessageSchema } from "../schemas/notification.js"

export async function saveNotification(data: unknown) {
    const notification = notificationMessageSchema.parse(data)

    return prisma.notification.createMany({
        data: [notification],
        skipDuplicates: true,
    })
}