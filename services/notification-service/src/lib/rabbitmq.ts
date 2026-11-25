import { connect, type Channel, type ChannelModel } from "amqplib"

export const NOTIFICATION_EXCHANGE = "notifications"

export const NOTIFICATION_QUEUE = "notifications.create"
export const NOTIFICATION_ROUTING_KEYS = {
    comment_created: "comment.created",
    reply_created: "reply.created",
    rating: "rating.created",
} as const

export const NOTIFICATION_DLX = "notifications.dead"
export const NOTIFICATION_DLQ = "notifications.failed"
export const NOTIFICATION_FAILED_ROUTING_KEY = "notification.failed"

export async function connectRabbitMQ(
    onChannelReady: (channel: Channel) => Promise<void>,
) {
    const hostname = process.env.RABBITMQ_HOST
    const username = process.env.RABBITMQ_DEFAULT_USER
    const password = process.env.RABBITMQ_DEFAULT_PASS

    if (!hostname || !username || !password) {
        throw new Error("RabbitMQ configuration is missing.")
    }

    const connection = await connect(
        {
            hostname,
            port: 5672,
            username,
            password,
            heartbeat: 30,
        },
        {
            timeout: 10_000,
            recovery: {
                initialDelay: 1_000,
                maxDelay: 30_000,
                initialMaxRetries: 5,
                maxRetries: Infinity,
                // Her bağlantı kurulduğunda kanal, kuyruklar ve consumer yeniden hazırlanır.
                async setup(model: ChannelModel) {
                    // İlk kurulum sırasında oluşabilecek bağlantı hatalarını da karşıla.
                    model.on("error", (error) => {
                        console.error("RabbitMQ connection error:", error)
                    })

                    const channel = await model.createChannel()

                    channel.on("error", (error) => {
                        console.error("RabbitMQ channel error:", error)
                    })

                    await channel.assertExchange(NOTIFICATION_EXCHANGE, "direct", {
                        durable: true,
                    })

                    await channel.assertExchange(NOTIFICATION_DLX, "direct", {
                        durable: true,
                    })

                    await channel.assertQueue(NOTIFICATION_DLQ, {
                        durable: true,
                        arguments: {
                            "x-queue-type": "quorum",
                        },
                    })

                    await channel.bindQueue(
                        NOTIFICATION_DLQ,
                        NOTIFICATION_DLX,
                        NOTIFICATION_FAILED_ROUTING_KEY,
                    )

                    await channel.assertQueue(NOTIFICATION_QUEUE, {
                        durable: true,
                        arguments: {
                            "x-queue-type": "quorum",
                        },
                    })

                    for (const routingKey of Object.values(NOTIFICATION_ROUTING_KEYS)) {
                        await channel.bindQueue(
                            NOTIFICATION_QUEUE,
                            NOTIFICATION_EXCHANGE,
                            routingKey,
                        )
                    }

                    await onChannelReady(channel)
                },
            },
        },
    )

    connection.on("error", (error) => {
        console.error("RabbitMQ recovery connection error:", error)
    })

    connection.on("disconnect", (error) => {
        console.error("RabbitMQ disconnected:", error.message)
    })

    connection.on("reconnect-scheduled", ({ attempt, delay }) => {
        console.log(`RabbitMQ reconnect attempt ${attempt} in ${delay}ms`)
    })

    connection.on("connect", () => {
        console.log("RabbitMQ reconnected")
    })

    return { connection }
}
