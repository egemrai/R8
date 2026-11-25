import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import prisma from "@/lib/prisma"
import type { Prisma } from "@/generated/prisma/client"
import { z } from "zod"
import { publishNotification } from "@/jobs/rabbitmq/producers/notification"
import { closeRabbitMQ } from "@/lib/rabbitmq"

const notificationBaseSchema = z.strictObject({
    id: z.uuid(),
    targetId: z.string().min(1).max(128),
    senderId: z.string().min(1).max(128).nullable(),
    receiverId: z.string().min(1).max(128),
})

const notificationSchema = z.discriminatedUnion("type", [
    notificationBaseSchema.extend({
        type: z.literal("comment_created"),
        targetType: z.enum(["post", "comment"]),
    }),
    notificationBaseSchema.extend({
        type: z.literal("reply_created"),
        targetType: z.literal("comment"),
    }),
    notificationBaseSchema.extend({
        type: z.literal("rating"),
        targetType: z.literal("post"),
    }),
])

async function claimNotificationOutbox() {
    const now = new Date()

    const availableWhere: Prisma.NotificationOutboxWhereInput = {
        publishedAt: null,
        nextAttemptAt: { lte: now },
        OR: [
            { lockedUntil: null },
            { lockedUntil: { lte: now } },
        ],
    }

    const pending = await prisma.notificationOutbox.findFirst({
        where: availableWhere,
        orderBy: [
            { createdAt: "asc" },
            { id: "asc" },
        ],
        select: { id: true },
    })

    if (!pending) return null

    const claimed = await prisma.notificationOutbox.updateManyAndReturn({
        where: {
            ...availableWhere,
            id: pending.id,
        },
        data: {
            lockToken: randomUUID(),
            lockedUntil: new Date(Date.now() + 60_000),
            attempts: { increment: 1 },
        },
    })

    return claimed[0] ?? null
}

async function publishNextNotification() {
    const outbox = await claimNotificationOutbox()

    if (!outbox) return false

    const ownershipWhere: Prisma.NotificationOutboxWhereInput = {
        id: outbox.id,
        lockToken: outbox.lockToken,
        publishedAt: null,
    }

    try {
        const notification = notificationSchema.parse(outbox.payload)

        if (notification.id !== outbox.id) {
            throw new Error("Notification ID does not match outbox ID.")
        }

        await publishNotification(notification)

        await prisma.notificationOutbox.updateMany({
            where: ownershipWhere,
            data: {
                publishedAt: new Date(),
                lastError: null,
                lockedUntil: null,
                lockToken: null,
            },
        })

        console.log("Notification published:", outbox.id)
    } catch (error) {
        const retryDelay = Math.min(
            5_000 * 2 ** Math.min(outbox.attempts - 1, 6),
            300_000
        )

        await prisma.notificationOutbox.updateMany({
            where: ownershipWhere,
            data: {
                lastError: error instanceof Error
                    ? error.message
                    : String(error),
                nextAttemptAt: new Date(Date.now() + retryDelay),
                lockedUntil: null,
                lockToken: null,
            },
        })

        console.error("Outbox notification publish failed:", outbox.id, error)
    }

    return true
}

let isStopping = false

function requestShutdown() {
    if (isStopping) return

    isStopping = true
    console.log("Notification outbox worker is stopping")
}

process.once("SIGTERM", requestShutdown)
process.once("SIGINT", requestShutdown)

async function runNotificationOutboxWorker() {
    console.log("Notification outbox worker started")

    try {
        while (!isStopping) {
            try {
                const processed = await publishNextNotification()

                if (!processed) {
                    await sleep(1000)
                }
            } catch (error) {
                console.error("Notification outbox worker error:", error)
                await sleep(5000)
            }
        }
    } finally {
        try {
            await closeRabbitMQ()
        } finally {
            await prisma.$disconnect()
        }

        console.log("Notification outbox worker stopped")
    }
}

void runNotificationOutboxWorker().catch((error) => {
    console.error("Notification outbox worker stopped:", error)
    process.exitCode = 1
})
