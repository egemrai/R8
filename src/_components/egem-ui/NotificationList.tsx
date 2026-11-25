"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react"
import { toast } from "sonner"
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll"
import type {
    NotificationCursor,
    NotificationItem,
    NotificationsResponse,
} from "@/types/notification"

const notificationLabels: Record<NotificationItem["type"], string> = {
    comment_created: "commented on your post",
    comment_liked: "liked your comment",
    comment_disliked: "disliked your comment",
    reply_created: "replied to your comment",
    reply_liked: "liked your reply",
    reply_disliked: "disliked your reply",
    rating: "rated your post",
}

type NotificationListProps = {
    view?: "unread" | "all"
    page?: number
    onNavigate?: () => void
}

export function NotificationList({
    view = "unread",
    page = 1,
    onNavigate,
}: NotificationListProps) {
    const router = useRouter()
    const [notifications, setNotifications] = useState<NotificationItem[]>([])
    const [nextCursor, setNextCursor] = useState<NotificationCursor | null>(null)
    const [hasMore, setHasMore] = useState(true)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [isClearing, setIsClearing] = useState(false)

    const controllerRef = useRef<AbortController | null>(null)
    const clearControllerRef = useRef<AbortController | null>(null)
    const readRequestsRef = useRef(new Map<string, {
        controller: AbortController
        promise: Promise<boolean>
    }>())
    const readAtByIdRef = useRef(new Map<string, string>())

    const fetchNotifications = useCallback(
        (cursor: NotificationCursor | null = null) => {
            // Devam eden istek varsa ikinci isteği başlatma.
            if (
                controllerRef.current &&
                !controllerRef.current.signal.aborted
            ) {
                return
            }

            const controller = new AbortController()
            controllerRef.current = controller

            const params = new URLSearchParams({ view })

            if (view === "all") {
                params.set("page", String(page))
            }

            if (cursor) {
                params.set("cursorId", cursor.id)
                params.set("cursorCreatedAt", cursor.createdAt)
            }

            const query = params.toString()
            const url = query
                ? `/api/notifications?${query}`
                : "/api/notifications"

            return fetch(url, {
                signal: controller.signal,
                cache: "no-store",
            }).then(async (response) => {
                if (!response.ok) {
                    throw new Error("Failed to load notifications.")
                }

                const data: NotificationsResponse = await response.json()

                if (controller.signal.aborted) return

                // Geç dönen liste isteği, yerelde okunan kartın noktasını geri getirmesin.
                const incomingNotifications = data.notifications.map(notification => {
                    const readAt = readAtByIdRef.current.get(notification.id)
                    return readAt ? { ...notification, readAt } : notification
                })

                setNotifications(previous => {
                    if (!cursor) return incomingNotifications

                    // Aynı bildirim ikinci kez listeye eklenmesin.
                    const existingIds = new Set(
                        previous.map(notification => notification.id)
                    )

                    return [
                        ...previous,
                        ...incomingNotifications.filter(
                            notification => !existingIds.has(notification.id)
                        ),
                    ]
                })

                setNextCursor(data.nextCursor)
                setHasMore(data.hasMore)
                setError(null)
            }).catch((error: unknown) => {
                if (controller.signal.aborted) return

                setError(
                    error instanceof Error
                        ? error.message
                        : "Failed to load notifications."
                )
            }).finally(() => {
                if (controllerRef.current === controller) {
                    controllerRef.current = null
                }

                if (!controller.signal.aborted) {
                    setIsLoading(false)
                }
            })
        },
        [view, page]
    )

    useEffect(() => {
        void fetchNotifications()

        const readRequests = readRequestsRef.current

        return () => {
            controllerRef.current?.abort()
            clearControllerRef.current?.abort()
            for (const request of readRequests.values()) {
                request.controller.abort()
            }
        }
    }, [fetchNotifications])

    const loadMore = useCallback(() => {
        if (clearControllerRef.current) return
        if (isLoading || error || !hasMore || !nextCursor) return

        setIsLoading(true)
        void fetchNotifications(nextCursor)
    }, [isLoading, error, hasMore, nextCursor, fetchNotifications])

    const loaderRef = useInfiniteScroll({
        loading: isLoading,
        hasMore: view === "unread" && hasMore && !error && !isClearing,
        onLoadMore: loadMore,
    })

    const markAsRead = (notification: NotificationItem): Promise<boolean> => {
        if (notification.readAt !== null || readAtByIdRef.current.has(notification.id)) {
            return Promise.resolve(true)
        }

        const existingRequest = readRequestsRef.current.get(notification.id)
        if (existingRequest) return existingRequest.promise
        if (clearControllerRef.current) return Promise.resolve(false)

        const controller = new AbortController()
        const promise = fetch(
            `/api/notifications/${encodeURIComponent(notification.id)}/read`,
            { method: "PATCH", signal: controller.signal }
        ).then(async response => {
            if (!response.ok) {
                throw new Error("Failed to mark notification as read.")
            }

            const data: { id: string; readAt: string } = await response.json()
            if (controller.signal.aborted) return false

            if (data.id !== notification.id || !Number.isFinite(Date.parse(data.readAt))) {
                throw new Error("Invalid notification read response.")
            }

            readAtByIdRef.current.set(notification.id, data.readAt)
            setNotifications(previous => previous.map(item => (
                item.id === notification.id ? { ...item, readAt: data.readAt } : item
            )))
            window.dispatchEvent(new Event("notifications-updated"))
            return true
        }).catch((error: unknown) => {
            if (!controller.signal.aborted) {
                toast.error("Failed to mark notification as read.", {
                    description: error instanceof Error ? error.message : String(error),
                })
            }
            return false
        }).finally(() => {
            if (readRequestsRef.current.get(notification.id)?.controller === controller) {
                readRequestsRef.current.delete(notification.id)
            }
        })

        readRequestsRef.current.set(notification.id, { controller, promise })
        return promise
    }

    const openNotification = async (notification: NotificationItem) => {
        const wasRead = await markAsRead(notification)
        if (!wasRead) return

        if (notification.postId) {
            const params = new URLSearchParams({ postId: notification.postId })
            if (notification.targetType === "comment") {
                params.set("commentId", notification.targetId)
            }
            router.push(`/post?${params}`)
            onNavigate?.()
        } else {
            toast.error("This notification's target is no longer available.")
        }
    }

    const clearNotifications = async () => {
        if (clearControllerRef.current) return

        const controller = new AbortController()
        clearControllerRef.current = controller
        setIsClearing(true)

        try {
            const response = await fetch("/api/notifications/read-all", {
                method: "PATCH",
                signal: controller.signal,
            })

            if (!response.ok) {
                throw new Error("Failed to clear notifications.")
            }

            if (controller.signal.aborted) return

            // Devam eden eski liste isteği boşaltılan kartları geri eklemesin.
            controllerRef.current?.abort()
            setNotifications([])
            setNextCursor(null)
            setHasMore(false)
            setIsLoading(false)
            setError(null)
            window.dispatchEvent(new Event("notifications-updated"))
        } catch (error) {
            if (!controller.signal.aborted) {
                toast.error("Failed to clear notifications.", {
                    description: error instanceof Error ? error.message : String(error),
                })
            }
        } finally {
            if (clearControllerRef.current === controller) {
                clearControllerRef.current = null
            }
            if (!controller.signal.aborted) setIsClearing(false)
        }
    }

    return (
        <>
            <div
                aria-label="Notification list"
                aria-busy={isLoading}
                className={view === "unread"
                    ? "max-h-[min(420px,60dvh)] overflow-y-auto overscroll-contain"
                    : "w-full"}
            >
                <ul className="divide-y divide-border">
                    {notifications.map(notification => (
                        <li
                            key={notification.id}
                            className="relative"
                            onMouseEnter={() => {
                                void markAsRead(notification)
                            }}
                        >
                            <button
                                type="button"
                                disabled={isClearing}
                                aria-label={`${notification.senderUsername ?? "Someone"} ${notificationLabels[notification.type]}`}
                                onClick={() => {
                                    void openNotification(notification)
                                }}
                                className="
                                    absolute inset-0 h-full w-full
                                    transition-colors hover:bg-muted/60
                                    focus-visible:outline-none focus-visible:ring-2
                                    focus-visible:ring-inset focus-visible:ring-blue-500
                                    disabled:cursor-wait
                                "
                            >
                            </button>
                            <div className="pointer-events-none relative px-4 py-4 pr-10">
                                {notification.readAt === null && (
                                    <span
                                        aria-label="Unread"
                                        className="absolute right-3 top-3 size-2 rounded-full bg-red-500"
                                    />
                                )}
                                <span className="block break-words text-sm">
                                    {notification.senderUsername ? (
                                        <Link
                                            href={`/user?username=${encodeURIComponent(notification.senderUsername)}`}
                                            onClick={onNavigate}
                                            className="pointer-events-auto relative z-10 font-semibold hover:underline"
                                        >
                                            {notification.senderUsername}
                                        </Link>
                                    ) : (
                                        <span className="font-semibold">Someone</span>
                                    )}{" "}
                                    {notificationLabels[notification.type]}
                                </span>

                                <time
                                    dateTime={notification.createdAt}
                                    className="mt-1 block text-xs text-muted-foreground"
                                >
                                    {new Date(notification.createdAt).toLocaleString(
                                        "en-GB"
                                    )}
                                </time>
                            </div>
                        </li>
                    ))}
                </ul>

                {!isLoading && !error && notifications.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                        No notifications yet.
                    </p>
                )}

                {error && (
                    <div role="alert" className="px-4 py-4 text-center">
                        <p className="text-sm text-red-500">{error}</p>

                        <button
                            type="button"
                            onClick={() => {
                                setError(null)
                                setIsLoading(true)
                                void fetchNotifications(nextCursor)
                            }}
                            className="mt-2 text-sm font-medium hover:underline"
                        >
                            Try again
                        </button>
                    </div>
                )}

                {isLoading && (
                    <div
                        role="status"
                        className="flex items-center justify-center gap-2 py-4"
                    >
                        <LoaderCircle
                            aria-hidden="true"
                            className="size-4 animate-spin"
                        />
                        <span className="text-sm text-muted-foreground">
                            Loading notifications...
                        </span>
                    </div>
                )}

                {view === "unread" && hasMore && !error && (
                    <div ref={loaderRef} className="h-2" aria-hidden="true" />
                )}
            </div>

            {view === "unread" ? (
                <div className="grid grid-cols-2 border-t border-border">
                    <Link
                        href="/notifications"
                        onClick={onNavigate}
                        className="px-3 py-3 text-center text-sm hover:bg-muted"
                    >
                        All notifications
                    </Link>

                    <button
                        type="button"
                        onClick={() => {
                            void clearNotifications()
                        }}
                        disabled={isClearing}
                        className="
                            border-l border-border px-3 py-3 text-sm
                            hover:bg-muted disabled:opacity-50
                        "
                    >
                        {isClearing ? "Clearing..." : "Clear notifications"}
                    </button>
                </div>
            ) : (
                <nav
                    aria-label="Notification pages"
                    className="flex items-center justify-center gap-5 border-t border-border p-3"
                >
                    <button
                        type="button"
                        aria-label="Previous page"
                        disabled={page <= 1 || isLoading}
                        onClick={() => router.push(`/notifications?page=${page - 1}`)}
                        className="rounded-md p-2 hover:bg-muted disabled:opacity-40"
                    >
                        <ChevronLeft aria-hidden="true" className="size-5" />
                    </button>

                    <span aria-current="page" className="text-sm">Page {page}</span>

                    <button
                        type="button"
                        aria-label="Next page"
                        disabled={!hasMore || isLoading || Boolean(error) || page >= 1_000_000}
                        onClick={() => router.push(`/notifications?page=${page + 1}`)}
                        className="rounded-md p-2 hover:bg-muted disabled:opacity-40"
                    >
                        <ChevronRight aria-hidden="true" className="size-5" />
                    </button>
                </nav>
            )}
        </>
    )
}
