import type { Channel } from "amqplib"
import { NOTIFICATION_QUEUE } from "../lib/rabbitmq.js"
import { saveNotification } from "../handlers/notification.js"
import { ZodError } from "zod"


export async function startNotificationConsumer(channel: Channel) {
    let channelClosed = false
    channel.once("close", () => {
        channelClosed = true
    })

    await channel.prefetch(1)

    const activeMessages = new Set<Promise<void>>()

    const { consumerTag } = await channel.consume(
        NOTIFICATION_QUEUE,
        (message) => {
            if (!message) return

            // message İçinde şunlar bulunur:
            // - message.content: Gönderdiğin JSON verisinin Buffer hâli.
            // - message.fields: Routing key ve teslimat numarası (deliveryTag) gibi bilgiler.
            // - message.properties: Mesaj başlıkları ve varsa messageId gibi özellikler.
            // JSON’un içine koyduğumuz bildirim id’si ise JSON.parse(...) sonrasında data içinde bulunur.

            const processing = (async () => {
                try {
                    const data: unknown = JSON.parse(message.content.toString())

                    const result = await saveNotification(data)

                    //channel.ack(message) ile RabbitMQ’ya hangi teslimatı onayladığımızı belirtiriz.
                    channel.ack(message)

                    console.log("Notifications created:", result.count)
                } catch (error) {
                    console.error("Notification processing failed:", error)

                    // //  nack(message, false, false) açıklama altta ve nack vs reject açıklama dc rabbitmq içinde adı: nack vs reject
                    // // - message: Bu mesajı reddet.
                    // // - İlk false: Diğer bekleyen mesajları etkileme.
                    // // - İkinci false: Mesajı tekrar ana kuyruğa koyma.
                    // channel.nack(message, false, false)
                    //  üstteki nack yerine alttaki reject eklendi. çünkü nack(..., true) ile geri bırakmak başarısız teslimat sayacını artırmıyor.  reject(..., true) artırıyor; böylece koyduğumuz delivery-limit: 3 sınırı çalışıyor.

                    // Geçersiz JSON veya şemaya uymayan veri tekrar denenmez.
                    if (error instanceof SyntaxError || error instanceof ZodError) {
                        channel.reject(message, false)  // 2.param false olunca -> Kuyruğa geri koyma; mevcut policy sayesinde DLQ’ya gönder.
                        return
                    }

                    // Diğer işleme hatalarında mesaj tekrar denensin.
                    channel.reject(message, true) // 2.param true olunca -> Yeniden işlenmesi için kuyruğa bırak. delivery-limit sonsuz tekrarı engeller.

                }
            })().catch((error) => {
                console.error("Notification delivery handling failed:", error)
            })

            activeMessages.add(processing)

            void processing.finally(() => {
                activeMessages.delete(processing)
            })
        },
        // noAck: false, “otomatik onay verme, onayı ben vereceğim” demek.
        // - false: Mesajı aldıktan sonra bizim ack veya nack vermemiz beklenir.
        // - true: RabbitMQ mesajı gönderdiğinde tamamlanmış sayar; DB kaydının başarılı olmasını beklemez.
        { noAck: false },
    )

    console.log("Notification consumer is waiting for messages")

    let stopPromise: Promise<void> | undefined

    return function stopNotificationConsumer() {
        stopPromise ??= (async () => {
            try {
                if (!channelClosed) {
                    await channel.cancel(consumerTag)
                }
            } catch (error) {
                // Bağlantı zaten kopmuşsa consumer iptali gönderilemez.
                if (!channelClosed) throw error
            } finally {
                await Promise.allSettled([...activeMessages])
            }
        })()

        return stopPromise
    }
}
