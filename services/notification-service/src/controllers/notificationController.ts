import type { RequestHandler } from "express"
import { z } from "zod"
import { prisma } from "../lib/prisma.js"

const querySchema = z.object({
    view: z.enum(["unread", "all"]).default("unread"),
    page: z.coerce.number().int().min(1).max(1_000_000).optional(),
    cursorId: z.string().trim().min(1).max(128).optional(),
    cursorCreatedAt: z.iso.datetime().optional(),
}).refine(
    data => Boolean(data.cursorId) === Boolean(data.cursorCreatedAt),
    { message: "Cursor ID and date must be provided together." }
).refine(
    data => data.view === "all"
        ? !data.cursorId
        : data.page === undefined,
    { message: "Invalid pagination for the selected view." }
)

export const fetchNotifications: RequestHandler = async (req, res) => {
    res.set("Cache-Control", "private, no-store")

    const parsed = querySchema.safeParse(req.query)

    if (!parsed.success) {
        res.status(400).json({ error: "Invalid notification query." })
        return
    }

    try {
        const receiverId: string = res.locals.userId
        const { view, page, cursorId, cursorCreatedAt } = parsed.data

        const cursor = cursorId && cursorCreatedAt
            ? { id: cursorId, createdAt: new Date(cursorCreatedAt) }
            : null

        const take = view === "all" ? 30 : 10

        const fetchedNotifications = await prisma.notification.findMany({
            where: {
                receiverId,
                ...(view === "unread" ? { readAt: null } : {}),
                ...(cursor ? {
                    OR: [
                        { createdAt: { lt: cursor.createdAt } },
                        {
                            createdAt: cursor.createdAt,
                            id: { lt: cursor.id },
                        },
                    ],
                } : {}),
            },
            orderBy: [
                { createdAt: "desc" },
                { id: "desc" },
            ],
            skip: view === "all" ? ((page ?? 1) - 1) * take : 0,
            take: take + 1,
            select: {
                id: true,
                type: true,
                targetType: true,
                targetId: true,
                senderId: true,
                readAt: true,
                createdAt: true,
            },
        })

        const hasMore = fetchedNotifications.length > take
        const notifications = fetchedNotifications.slice(0, take)
        const lastNotification = notifications.at(-1)

        res.json({
            notifications,
            hasMore,
            nextCursor: view === "unread" && hasMore && lastNotification
                ? {
                    id: lastNotification.id,
                    createdAt: lastNotification.createdAt.toISOString(),
                }
                : null,
        })
    } catch (error) {
        console.error("Failed to fetch notifications:", error)

        res.status(500).json({
            error: "Failed to fetch notifications.",
        })
    }
}

export const fetchUnreadNotificationCount: RequestHandler = async (req, res) => {
    res.set("Cache-Control", "private, no-store")

    try {
        const receiverId: string = res.locals.userId

        const unreadCount = await prisma.notification.count({
            where: {
                receiverId,
                readAt: null,
            },
        })

        res.json({ unreadCount })
    } catch (error) {
        console.error("Failed to count unread notifications:", error)

        res.status(500).json({
            error: "Failed to count unread notifications.",
        })
    }
}

export const markNotificationAsRead: RequestHandler = async (req, res) => {
    res.set("Cache-Control", "private, no-store")

    const parsed = z.string().trim().min(1).max(128).safeParse(req.params.id)

    if (!parsed.success) {
        res.status(400).json({ error: "Invalid notification ID." })
        return
    }

    try {
        const id = parsed.data
        const receiverId: string = res.locals.userId
        const readAt = new Date()

        const updated = await prisma.notification.updateMany({
            where: {
                id,
                receiverId,
                readAt: null,
            },
            data: { readAt },
        })

        if (updated.count > 0) {
            res.json({ id, readAt })
            return
        }

        // Güncellenmediyse zaten okunmuş olabilir.
        const notification = await prisma.notification.findFirst({
            where: {
                id,
                receiverId,
            },
            select: {
                id: true,
                readAt: true,
            },
        })

        if (!notification) {
            res.status(404).json({ error: "Notification not found." })
            return
        }

        res.json(notification)
    } catch (error) {
        console.error("Failed to mark notification as read:", error)

        res.status(500).json({
            error: "Failed to mark notification as read.",
        })
    }
}

export const markAllNotificationsAsRead: RequestHandler = async (req, res) => {
    res.set("Cache-Control", "private, no-store")

    try {
        const receiverId: string = res.locals.userId

        const updated = await prisma.notification.updateMany({
            where: {
                receiverId,
                readAt: null,
            },
            data: {
                readAt: new Date(),
            },
        })

        res.json({ count: updated.count })
    } catch (error) {
        console.error("Failed to mark all notifications as read:", error)

        res.status(500).json({
            error: "Failed to mark all notifications as read.",
        })
    }
}
