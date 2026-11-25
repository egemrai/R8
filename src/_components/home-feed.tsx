"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import FeedPostCard from "@/app/(post)/post/_components/feed-post-card"
import { Button } from "@/_components/ui/button"
import { authClient } from "@/lib/auth-client"
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll"
import type {
    CurrentUser, FeedCursor, FeedPage, FeedType, PostCardData,
} from "@/types/post"

export default function HomeFeed() {
    const { data: session, isPending } = authClient.useSession()
    const [selectedFeed, setSelectedFeed] = useState<FeedType | null>(null)

    const currentUser: CurrentUser | null = session ? {
        id: session.user.id,
        username: session.user.username ?? "",
        image: session.user.image ?? null,
    } : null
    const activeFeed = selectedFeed ?? (currentUser ? "following" : "admin")
    const userId = currentUser?.id
    const currentFeedKey = `${isPending ? "pending" : userId ?? "guest"}-${activeFeed}`
    const [feedKey, setFeedKey] = useState(currentFeedKey)
    const [posts, setPosts] = useState<PostCardData[]>([])
    const [nextCursor, setNextCursor] = useState<FeedCursor | null>(null)
    const [hasMore, setHasMore] = useState(true)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [emptyReason, setEmptyReason] = useState<FeedPage["emptyReason"]>(null)
    const requestRef = useRef<AbortController | null>(null)

    const fetchPosts = useCallback((
        cursor: FeedCursor | null,
        controller: AbortController
    ) => {
        const params = new URLSearchParams({ feed: activeFeed })

        if (cursor) {
            params.set("cursorId", cursor.id)
            params.set("cursorCreatedAt", cursor.createdAt)
        }

        return fetch(`/api/post/fetch-posts?${params}`, {
            signal: controller.signal,
        }).then(async response => {
            const data = await response.json()

            if (!response.ok) {
                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to load posts."
                )
            }

            if (controller.signal.aborted) return

            const page: FeedPage = data

            setPosts(prev => {
                if (!cursor) return page.posts

                const existingIds = new Set(prev.map(post => post.id))
                return [
                    ...prev,
                    ...page.posts.filter(post => !existingIds.has(post.id)),
                ]
            })
            setNextCursor(page.nextCursor)
            setHasMore(page.nextCursor !== null)
            setEmptyReason(page.emptyReason)
            setError(null)
        }).catch(error => {
            if (controller.signal.aborted) return

            setError(error instanceof Error ? error.message : "Failed to load posts.")
        }).finally(() => {
            if (!controller.signal.aborted) {
                requestRef.current = null
                setLoading(false)
            }
        })
    }, [activeFeed])

    useEffect(() => {
        if (isPending || (activeFeed === "following" && !userId)) return

        const controller = new AbortController()
        requestRef.current = controller
        void fetchPosts(null, controller)

        return () => {
            controller.abort()
            requestRef.current?.abort()
        }
    }, [fetchPosts, isPending, activeFeed, userId])

    const loadMore = () => {
        // Ref, state güncellenmeden gelen ikinci isteği de engeller.
        if (requestRef.current || (!hasMore && !error)) return

        const controller = new AbortController()
        requestRef.current = controller
        setLoading(true)
        setError(null)
        void fetchPosts(nextCursor, controller)
    }

    const loaderRef = useInfiniteScroll({
        loading: loading || isPending,
        hasMore: hasMore && posts.length > 0 && !error && !(activeFeed === "following" && !userId),
        onLoadMore: loadMore,
    })

    // Sekme veya kullanıcı değiştiğinde eski listeyi göstermeden state'leri sıfırlar.
    if (feedKey !== currentFeedKey) {
        setFeedKey(currentFeedKey)
        setPosts([])
        setNextCursor(null)
        setHasMore(true)
        setLoading(true)
        setError(null)
        setEmptyReason(null)
    }

    if (isPending) {
        return <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading posts...</p>
    }

    return (
        <section className="mx-auto w-full max-w-2xl space-y-6">
            <div role="group" aria-label="Post feed" className="grid grid-cols-2 gap-2 rounded-xl border p-1">
                <Button
                    type="button"
                    variant={activeFeed === "following" ? "secondary" : "ghost"}
                    aria-pressed={activeFeed === "following"}
                    onClick={() => setSelectedFeed("following")}
                >
                    Following posts
                </Button>
                <Button
                    type="button"
                    variant={activeFeed === "admin" ? "secondary" : "ghost"}
                    aria-pressed={activeFeed === "admin"}
                    onClick={() => setSelectedFeed("admin")}
                >
                    Admin posts
                </Button>
            </div>

            {activeFeed === "following" && !currentUser ? (
                <p role="status" className="py-8 text-center text-sm text-muted-foreground">
                    Sign in to show
                </p>
            ) : (
                <div className="space-y-6" aria-busy={loading}>
                    {posts.map(post => (
                        <FeedPostCard
                            key={post.id}
                            post={post}
                            canRate={Boolean(currentUser)}
                            isOwner={post.authorId === currentUser?.id}
                            currentUser={currentUser}
                            onCommentCountChange={commentCount => {
                                setPosts(prev => prev.map(currentPost =>
                                    currentPost.id === post.id
                                        ? { ...currentPost, commentCount }
                                        : currentPost
                                ))
                            }}
                            onRatingsSubmitted={result => {
                                const ratingsByImageId = new Map(
                                    result.images.map(image => [image.id, image])
                                )

                                setPosts(prev => prev.map(currentPost => {
                                    if (currentPost.id !== result.postId) return currentPost

                                    return {
                                        ...currentPost,
                                        raterCount: result.raterCount,
                                        images: currentPost.images.map(image => ({
                                            ...image,
                                            ...ratingsByImageId.get(image.id),
                                        })),
                                    }
                                }))
                            }}
                        />
                    ))}

                    {!loading && !error && posts.length === 0 && (
                        <p role="status" className="py-8 text-center text-sm text-muted-foreground">
                            {emptyReason === "not-following"
                                ? "You aren't following anyone yet."
                                : activeFeed === "following"
                                    ? "The people you follow haven't posted yet."
                                    : "No admin posts yet."}
                        </p>
                    )}

                    {error && (
                        <div className="space-y-3 py-4 text-center">
                            <p role="alert" className="text-sm text-destructive">{error}</p>
                            <Button type="button" variant="outline" onClick={loadMore}>
                                Try again
                            </Button>
                        </div>
                    )}

                    {loading && (
                        <p role="status" className="py-4 text-center text-sm text-muted-foreground">
                            Loading posts...
                        </p>
                    )}

                    {hasMore && !error && <div ref={loaderRef} className="h-4" aria-hidden="true" />}
                </div>
            )}
        </section>
    )
}
