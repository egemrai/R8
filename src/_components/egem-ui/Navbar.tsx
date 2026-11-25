'use client'

import Link from "next/link"
import { Menu } from "lucide-react"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/_components/ui/dropdown-menu"
import { usePathname } from "next/navigation"
import { authClient } from "@/lib/auth-client"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll"
import { CldImage } from "next-cloudinary"
import Image from "next/image"
import { getProfileImageSource } from "@/utils/user-image-letter"
import { NotificationBell } from "./NotificationBell"

export function Navbar() {
    const pathname = usePathname()

    /*
    CLIENT SESSION

    Browser içinde çalışır.
  */
    const {
        data: session,
        isPending,
    } = authClient.useSession()

    const [users, setUsers] = useState<any[]>([])

    const [searchInput, setSearchInput] = useState("")

    const [cursor, setCursor] = useState<string | null>(null)
    const [hasMore, setHasMore] = useState(false)
    const [loading, setLoading] = useState(false)

    const username = session?.user.username ?? ""
    const isSearchOpen = searchInput.trim().length > 0
    const [showSearch, setShowSearch] = useState(false)

    async function fetchUsers({
        reset = false,
        signal,
    }: {
        reset?: boolean
        signal?: AbortSignal
    }) {

        if (!searchInput.trim() || signal?.aborted) return
        if (loading && !reset) return
        if (!hasMore && !reset) return

        setLoading(true)

        try {
            //cursor yerine başka isim bulamadım _ ekledim
            const cursor_ = reset ? undefined : cursor

            // API / server action
            const res = await fetch("/api/user/fetch-users", {
                method: "POST",
                signal,
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    searchInput: searchInput,
                    cursor: cursor_,
                }),
            })

            const data = await res.json()
            if (signal?.aborted) return
            if (!res.ok) {
                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to load users."
                )
            }


            setUsers(prev => reset ? data.users : [...prev, ...data.users])
            setCursor(data.cursor)
            setHasMore(data.hasMore)

        } catch (error) {
            if (signal?.aborted) return

            toast.error("Failed to load users.", {
                description: error instanceof Error
                    ? error.message
                    : String(error),
            })
        } finally {
            if (!signal?.aborted) {
                setLoading(false)
            }
        }
    }

    const controllerRef = useRef<AbortController | null>(null)

    const loaderRef = useInfiniteScroll({
        loading,
        hasMore,
        onLoadMore: () => fetchUsers({ reset: false, signal: controllerRef.current?.signal })
    })

    const usersList = (
        <div className="overflow-y-auto">
            <div className="flex flex-col gap-1">
                {users.map((user, i) => (
                    <Link
                        key={user.id}
                        href={`/user?username=${encodeURIComponent(user.username)}`}
                        onClick={() => setShowSearch(false)}
                        className="flex items-center gap-3 px-4 py-3 text-black transition-colors hover:bg-zinc-100 focus-visible:bg-zinc-100"
                    >
                        <div className="size-10 shrink-0 overflow-hidden rounded-full">
                            {user.image ? (
                                <CldImage
                                    src={user.image}
                                    width={40}
                                    height={40}
                                    crop="fill"
                                    alt={`${user.username} profile picture`}
                                    className="h-full w-full object-cover"
                                />
                            ) : (
                                <Image
                                    src={getProfileImageSource(user.username)}
                                    width={40}
                                    height={40}
                                    alt={`${user.username} profile picture`}
                                    className="h-full w-full object-cover"
                                />
                            )}
                        </div>

                        <span className="min-w-0 truncate text-sm font-medium">
                            {user.username}
                        </span>
                    </Link>

                ))}
            </div>


            {hasMore && (
                <div ref={loaderRef} className="border-s-2 w-full border-amber-500 h-10" />
            )}
        </div>
    )

    useEffect(() => {
        if (!searchInput.trim()) return

        const controller = new AbortController()
        controllerRef.current = controller

        const timer = setTimeout(() => {
            fetchUsers({
                reset: true,
                signal: controller.signal
            })
        }, 400)

        return () => {
            clearTimeout(timer)
            controller.abort()
        }
    }, [searchInput])

    return (

        <header className="sticky top-0 z-50 border-b bg-blue-500">
            <div className="mx-auto grid h-16 max-w-7xl
                    grid-cols-[auto_minmax(0,1fr)_auto]
                    items-center gap-3 px-4
                    min-[901px]:grid-cols-[minmax(0,1fr)_minmax(0,24rem)_minmax(0,1fr)]
                    min-[901px]:gap-6
                    min-[901px]:px-6"
            >

                {/* SOL: Logo */}
                <Link
                    href="/"
                    className="justify-self-start font-bold text-white"
                >
                    R8
                </Link>

                {/* ORTA: Kullanıcı arama */}
                <div className="relative min-w-0"
                    onBlur={event => {
                        if (!event.currentTarget.contains(event.relatedTarget)) {
                            setShowSearch(false)
                        }
                    }}
                >
                    <input
                        type="search"
                        value={searchInput}
                        onFocus={() => setShowSearch(true)}
                        onChange={e => {
                            setSearchInput(e.target.value)
                            setUsers([])
                            setLoading(false)
                        }
                        }
                        placeholder="Search user..."
                        aria-label="Search user"
                        className={`
                            w-full min-w-0 border border-gray-200
                            bg-white px-3 py-2 text-sm text-black
                            placeholder:text-gray-500
                            focus:outline-none
                            ${isSearchOpen ? "rounded-t-md" : "rounded-md"}
                        `}
                    />
                    {isSearchOpen && showSearch && (
                        <div
                            className="
                absolute left-0 top-full z-50
                max-h-80 min-h-32 w-full
                overflow-y-auto rounded-b-lg
                border border-t-0 border-gray-200
                bg-white text-black shadow-lg
            "
                        >
                            {users.length > 0
                                ?
                                loading ? <div>
                                    {usersList}
                                    <p>Loading...</p>
                                </div>
                                    : <div>{usersList}</div>
                                : loading && <p>Loading...</p>
                            }

                        </div>
                    )}
                </div>

                {/* SAĞ: Kullanıcı menüsü veya giriş bağlantısı */}
                <div className="min-w-0 justify-self-end">
                    {session && (
                        <div className="flex items-center gap-3 min-[601px]:gap-6">
                            <Link
                                href="/create-post"
                                className={
                                    pathname === "/create-post"
                                        ? "hidden whitespace-nowrap text-red-500 min-[601px]:block"
                                        : "hidden whitespace-nowrap text-white min-[601px]:block"
                                }
                            >
                                Create post
                            </Link>

                            <NotificationBell key={session.user.id} />

                            {/* MASAÜSTÜ */}
                            <nav className="hidden items-center gap-6 min-[601px]:flex">
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <button
                                            type="button"
                                            className="
                                                max-w-32 truncate text-white
                                                outline-none hover:cursor-pointer
                                                hover:text-amber-500
                                            "
                                        >
                                            {username}
                                        </button>
                                    </DropdownMenuTrigger>

                                    <DropdownMenuContent
                                        align="end"
                                        className="w-40"
                                    >
                                        <DropdownMenuItem asChild>
                                            <Link href={`/user?username=${encodeURIComponent(username)}`}>
                                                Profile
                                            </Link>
                                        </DropdownMenuItem>

                                        <DropdownMenuItem asChild>
                                            <Link href="/account/user-info">
                                                User info
                                            </Link>
                                        </DropdownMenuItem>

                                        <DropdownMenuItem asChild>
                                            <Link
                                                href="/"
                                                onClick={() => authClient.signOut()}
                                            >
                                                Sign Out
                                            </Link>
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </nav>

                            {/* MOBİL */}
                            <div className="min-[601px]:hidden">
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <button
                                            type="button"
                                            aria-label="Menüyü aç"
                                            className="rounded-md p-2 text-white hover:bg-blue-600"
                                        >
                                            <Menu className="h-5 w-5" />
                                        </button>
                                    </DropdownMenuTrigger>

                                    <DropdownMenuContent
                                        align="end"
                                        className="w-40"
                                    >
                                        <DropdownMenuItem asChild>
                                            <Link href="/create-post">
                                                Create post
                                            </Link>
                                        </DropdownMenuItem>

                                        <DropdownMenuItem asChild>
                                            <Link href={`/user?username=${encodeURIComponent(username)}`}>
                                                Profile
                                            </Link>
                                        </DropdownMenuItem>

                                        <DropdownMenuItem asChild>
                                            <Link href="/account/user-info">
                                                User info
                                            </Link>
                                        </DropdownMenuItem>

                                        <DropdownMenuItem asChild>
                                            <Link
                                                href="/"
                                                onClick={() => authClient.signOut()}
                                            >
                                                Sign Out
                                            </Link>
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </div>
                    )}

                    {!isPending && !session && (
                        <Link
                            href="/sign-in"
                            className={
                                pathname === "/sign-in"
                                    ? "whitespace-nowrap text-orange-600"
                                    : "whitespace-nowrap text-white"
                            }
                        >
                            Sign in
                        </Link>
                    )}
                </div>



            </div>
        </header >
    )
}
