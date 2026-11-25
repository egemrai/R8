import { connect } from "amqplib"

export const NOTIFICATION_EXCHANGE = "notifications"

export const NOTIFICATION_QUEUE = "notifications.create"
export const NOTIFICATION_ROUTING_KEYS = {
    comment_created: "comment.created",
    reply_created: "reply.created",
    rating: "rating.created",
} as const

const rabbitMQGlobal = globalThis as unknown as {
    rabbitMQPromise?: ReturnType<typeof connectRabbitMQ>
}

export async function connectRabbitMQ() {
    const hostname = process.env.RABBITMQ_HOST
    const username = process.env.RABBITMQ_DEFAULT_USER
    const password = process.env.RABBITMQ_DEFAULT_PASS

    if (!hostname || !username || !password) {
        throw new Error("RabbitMQ configuration is missing.")
    }

    const connection = await connect({
        hostname,
        port: 5672,
        username,
        password,
        heartbeat: 30,
    })

    connection.on("error", (error) => {
        console.error("RabbitMQ connection error:", error)
    })

    try {
        const channel = await connection.createConfirmChannel()

        channel.on("error", (error) => {
            console.error("RabbitMQ channel error:", error)
        })

        await channel.assertExchange(NOTIFICATION_EXCHANGE, "direct", {
            durable: true,
        })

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

        return { connection, channel }
    } catch (error) {
        await connection.close().catch((closeError) => {
            console.error("RabbitMQ connection close error:", closeError)
        })

        throw error
    }
}

export function getRabbitMQ() {
    if (rabbitMQGlobal.rabbitMQPromise) {
        return rabbitMQGlobal.rabbitMQPromise
    }

    const promise = connectRabbitMQ()
        .then(({ connection, channel }) => {
            const clearConnection = () => {
                // Eski bağlantı kapanırsa yeni bağlantının kaydını silme.
                if (rabbitMQGlobal.rabbitMQPromise === promise) {
                    rabbitMQGlobal.rabbitMQPromise = undefined
                }
            }

            let connectionClosed = false

            connection.once("close", () => {
                connectionClosed = true
                clearConnection()
            })

            channel.once("close", () => {
                const isCurrentConnection =
                    rabbitMQGlobal.rabbitMQPromise === promise

                clearConnection()

                if (!isCurrentConnection) return

                queueMicrotask(() => {
                    if (connectionClosed) return

                    void connection.close().catch((error) => {
                        console.error("RabbitMQ connection close error:", error)
                    })
                })
            })

            return { connection, channel }
        })
        .catch((error) => {
            if (rabbitMQGlobal.rabbitMQPromise === promise) {
                rabbitMQGlobal.rabbitMQPromise = undefined
            }

            throw error
        })

    rabbitMQGlobal.rabbitMQPromise = promise

    return promise
}

export async function closeRabbitMQ() {
    const pendingConnection = rabbitMQGlobal.rabbitMQPromise

    if (!pendingConnection) return

    rabbitMQGlobal.rabbitMQPromise = undefined

    const { connection } = await pendingConnection

    await connection.close()
}
