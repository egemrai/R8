"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Bell } from "lucide-react"
import { toast } from "sonner"
import { Popover } from "radix-ui"
import { NotificationList } from "./NotificationList"

export function NotificationBell() {
    const [isOpen, setIsOpen] = useState(false)
    const [unreadCount, setUnreadCount] = useState<number | null>(null)
    const [isLoading, setIsLoading] = useState(true)

    const controllerRef = useRef<AbortController | null>(null)

    const fetchUnreadCount = useCallback(() => {
        controllerRef.current?.abort()

        const controller = new AbortController()
        controllerRef.current = controller

        return fetch("/api/notifications/unread-count", {
            signal: controller.signal,
            cache: "no-store",
        }).then(async (response) => {
            if (!response.ok) {
                throw new Error("Failed to load unread notification count.")
            }

            const data = await response.json()

            if (
                !Number.isSafeInteger(data.unreadCount) ||
                data.unreadCount < 0
            ) {
                throw new Error("Invalid unread notification count.")
            }

            if (!controller.signal.aborted) {
                setUnreadCount(data.unreadCount)
            }
        }).catch((error) => {
            if (controller.signal.aborted) return

            toast.error("Failed to load notifications.", {
                description: error instanceof Error
                    ? error.message
                    : String(error),
            })
        }).finally(() => {
            if (!controller.signal.aborted) {
                setIsLoading(false)
            }
        })
    }, [])

    useEffect(() => {
        void fetchUnreadCount()

        const refreshUnreadCount = () => {
            void fetchUnreadCount()
        }

        window.addEventListener("notifications-updated", refreshUnreadCount)

        return () => {
            window.removeEventListener("notifications-updated", refreshUnreadCount)
            controllerRef.current?.abort()
        }
    }, [fetchUnreadCount])

    return (
        <Popover.Root open={isOpen} onOpenChange={setIsOpen}>
            <Popover.Trigger asChild>
                <button
                    type="button"
                    onClick={() => {
                        setIsLoading(true)
                        void fetchUnreadCount()
                    }}
                    disabled={isLoading}
                    aria-label={
                        unreadCount !== null && unreadCount > 0
                            ? `Notifications, ${unreadCount} unread`
                            : "Notifications"
                    }
                    aria-busy={isLoading}
                    className="
                        relative inline-flex size-10 shrink-0
                        items-center justify-center rounded-full
                        text-white transition-colors
                        hover:bg-blue-600
                        focus-visible:outline-none focus-visible:ring-2
                        focus-visible:ring-white
                        disabled:cursor-wait
                    "
                >
                    <Bell className="size-6" />

                    {unreadCount !== null && unreadCount > 0 && (
                        <span
                            aria-hidden="true"
                            className="
                                absolute -right-1 -top-1
                                flex h-5 min-w-5 items-center justify-center
                                rounded-full bg-red-500 px-1
                                text-[10px] font-semibold text-white
                            "
                        >
                            {unreadCount > 9 ? "9+" : unreadCount}
                        </span>
                    )}
                </button>
            </Popover.Trigger>

            <Popover.Portal>
                <Popover.Content
                    align="end"
                    sideOffset={10}
                    collisionPadding={12}
                    aria-label="Notifications"
                    className="
                        z-50 w-[360px] max-w-[calc(100vw-24px)]
                        overflow-hidden rounded-xl
                        border border-border
                        bg-popover text-popover-foreground shadow-lg
                    "
                >
                    <div className="border-b border-border px-4 py-3">
                        <h2 className="text-sm font-semibold">
                            Notifications
                        </h2>
                    </div>

                    <NotificationList onNavigate={() => setIsOpen(false)} />
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    )
}
