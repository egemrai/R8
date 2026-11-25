import prisma from "@/lib/prisma"
import type { NotificationItem, NotificationsResponse } from "@/types/notification"

type NotificationRecord = Omit<NotificationItem, "senderUsername" | "postId">

const responseHeaders = { "Cache-Control": "private, no-store" }

export async function GET(req: Request) {
    try {
        const gatewayUrl = process.env.API_GATEWAY_URL
        if (!gatewayUrl) throw new Error("API_GATEWAY_URL is required")

        const url = new URL("/api/notifications", gatewayUrl)
        url.search = new URL(req.url).search

        // Oturumu gateway doğrular; kullanıcı kimliği istemciden alınmaz.
        const response = await fetch(url, {
            headers: { Cookie: req.headers.get("cookie") ?? "" },
            cache: "no-store",
            signal: req.signal,
        })

        if (!response.ok) {
            return new Response(response.body, {
                status: response.status,
                headers: {
                    ...responseHeaders,
                    "Content-Type": response.headers.get("content-type") ?? "application/json",
                },
            })
        }

        const data: Omit<NotificationsResponse, "notifications"> & {
            notifications: NotificationRecord[]
        } = await response.json()

        const senderIds = [...new Set(data.notifications.flatMap(notification => (
            notification.senderId ? [notification.senderId] : []
        )))]
        const commentIds = [...new Set(data.notifications.flatMap(notification => (
            notification.targetType === "comment" ? [notification.targetId] : []
        )))]

        const [senders, comments] = await Promise.all([
            senderIds.length > 0
                ? prisma.user.findMany({
                    where: { id: { in: senderIds } },
                    select: { id: true, username: true },
                })
                : Promise.resolve([]),
            commentIds.length > 0
                ? prisma.comment.findMany({
                    where: { id: { in: commentIds } },
                    select: { id: true, postId: true },
                })
                : Promise.resolve([]),
        ])

        const usernameById = new Map(senders.map(sender => [sender.id, sender.username]))
        const postIdByCommentId = new Map(comments.map(comment => [comment.id, comment.postId]))

        return Response.json({
            ...data,
            notifications: data.notifications.map(notification => ({
                ...notification,
                senderUsername: notification.senderId
                    ? usernameById.get(notification.senderId) ?? null
                    : null,
                postId: notification.targetType === "post"
                    ? notification.targetId
                    : postIdByCommentId.get(notification.targetId) ?? null,
            })),
        }, { headers: responseHeaders })
    } catch (error) {
        if (!req.signal.aborted) {
            console.error("Failed to load notification details:", error)
        }

        return Response.json(
            { error: "Failed to load notifications." },
            { status: 500, headers: responseHeaders }
        )
    }
}
