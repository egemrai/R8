import dotenv from "dotenv"
import app from "./app.js"
import { connectRabbitMQ } from "./lib/rabbitmq.js"
import { startNotificationConsumer } from "./consumers/notification.js"
import { prisma } from "./lib/prisma.js"

dotenv.config({
    path:
        process.env.NODE_ENV === "production"
            ? ".env.production"
            : ".env.development",
})

const port = Number(process.env.PORT ?? "5002")

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.")
}

let isStopping = false
let stopCurrentConsumer: Awaited<ReturnType<typeof startNotificationConsumer>> | undefined
let consumerSetup = Promise.resolve()

const { connection } = await connectRabbitMQ((channel) => {
    consumerSetup = (async () => {
        if (isStopping) return

        await stopCurrentConsumer?.()

        if (isStopping) return

        stopCurrentConsumer = await startNotificationConsumer(channel)
    })()

    return consumerSetup
})

async function stopConsumer() {
    isStopping = true

    try {
        await consumerSetup
    } finally {
        await stopCurrentConsumer?.()
    }
}

const server = app.listen(port, () => {
    console.log(`Notification service running on port ${port}`)
})

let shutdownPromise: Promise<void> | undefined

function shutdown() {
    shutdownPromise ??= (async () => {
        console.log("Notification service is stopping")

        // Yeni mesaj ve HTTP isteği almayı durdur; mevcut işlemleri bekle.
        const results = await Promise.allSettled([
            stopConsumer(),
            new Promise<void>((resolve, reject) => {
                if (!server.listening) {
                    resolve()
                    return
                }

                server.close((error) => {
                    if (error) {
                        reject(error)
                        return
                    }

                    resolve()
                })
            }),
        ])

        for (const result of results) {
            if (result.status === "rejected") {
                console.error("Notification service shutdown error:", result.reason)
                process.exitCode = 1
            }
        }

        // İşlemler tamamlandıktan sonra bağlantıları kapat.
        try {
            await connection.close()
        } finally {
            await prisma.$disconnect()
        }

        console.log("Notification service stopped")
    })().catch((error) => {
        console.error("Notification service shutdown failed:", error)
        process.exitCode = 1
    })

    return shutdownPromise
}

process.once("SIGTERM", () => void shutdown())
process.once("SIGINT", () => void shutdown())

server.on("error", (error) => {
    console.error("Notification service startup error:", error)
    process.exitCode = 1
    void shutdown()
})
