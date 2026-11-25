import { randomUUID } from "node:crypto"
import type { ConfirmChannel } from "amqplib"
import type { NotificationMessage } from "@/types/notification"
import {
    getRabbitMQ,
    NOTIFICATION_EXCHANGE,
    NOTIFICATION_ROUTING_KEYS,
} from "@/lib/rabbitmq"

const publisherGlobal = globalThis as unknown as {
    returnedMessagesByChannel?: WeakMap<
        ConfirmChannel,
        Map<string, Error | null>
    >
}

const returnedMessagesByChannel =
    publisherGlobal.returnedMessagesByChannel ??= new WeakMap()

export async function publishNotification(
    notification: NotificationMessage
): Promise<void> {
    const { channel } = await getRabbitMQ()

    // Her kanal için tek bir return dinleyicisi oluştur.
    let pendingMessages = returnedMessagesByChannel.get(channel)

    if (!pendingMessages) {
        pendingMessages = new Map()
        returnedMessagesByChannel.set(channel, pendingMessages)

        const messages = pendingMessages

        channel.on("return", (message) => {
            const attemptId = message.properties.correlationId

            if (attemptId && messages.has(attemptId)) {
                messages.set(
                    attemptId,
                    new Error("Notification could not be routed to any queue.")
                )
            }
        })
    }

    const messages = pendingMessages
    const attemptId = randomUUID()
    const content = Buffer.from(JSON.stringify(notification))

    return new Promise<void>((resolve, reject) => {
        messages.set(attemptId, null)

        const timer = setTimeout(() => {
            finish(new Error("Notification publish confirmation timed out."))
        }, 10_000)

        function finish(error?: unknown) {
            const routingError = messages.get(attemptId)

            clearTimeout(timer)
            messages.delete(attemptId)

            if (error || routingError) {
                reject(error || routingError)
                return
            }

            resolve()
        }

        try {
            channel.publish(
                NOTIFICATION_EXCHANGE,
                NOTIFICATION_ROUTING_KEYS[notification.type],
                content,
                {
                    persistent: true,
                    mandatory: true,
                    contentType: "application/json",
                    messageId: notification.id,
                    correlationId: attemptId,
                },
                (error) => finish(error)
            )
        } catch (error) {
            finish(error)
        }
    })
}
