"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
    ChevronLeft, ChevronRight, LoaderCircle, MessageCircle, MoreHorizontal, Share2, Star, Trash2
} from "lucide-react"
import { Button } from "@/_components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/_components/ui/dropdown-menu"
import { toast } from "sonner"
import { CldImage } from "next-cloudinary"
import Image from "next/image"
import Link from "next/link"
import { getProfileImageSource } from "@/utils/user-image-letter"
import Comment, { CommentData } from "./comment"
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll"


type ScoreLocation =
    | "topLeft"
    | "topRight"
    | "bottomLeft"
    | "bottomRight"

interface ImageData {
    secureUrl: string
    width: number
    height: number
}

export interface PostCardData {
    id: string
    content: string | null
    direction: "horizontal" | "vertical"
    raterCount: number
    commentCount: number
    author: {
        username: string
        image: string | null
    }
    mergedImage: ImageData
    images: (ImageData & {
        id: string
        position: number
        scoreColor: string
        scoreLocation: ScoreLocation
        averageScore: number | null
        userScore: number | null
    })[]
}

interface PostCardProps {
    focusCommentId?: string
    post: PostCardData
    canRate: boolean
    isOwner: boolean
    currentUser: {
        id: string
        username: string
        image: string | null
    } | null
}

const scoreLocations: Record<ScoreLocation, string> = {
    topLeft: "left-2 top-2",
    topRight: "right-2 top-2",
    bottomLeft: "bottom-2 left-2",
    bottomRight: "bottom-2 right-2",
}

const scoreOptions = [1, 2, 3, 4, 5, 6, 7, 8]

export default function PostCard({ post, canRate, isOwner, currentUser, focusCommentId }: PostCardProps) {
    const router = useRouter()
    const carouselRef = useRef<HTMLDivElement>(null)
    const focusedCommentRef = useRef<string | null>(null)

    const [activeSlide, setActiveSlide] = useState(0)
    const [isRateSubmitting, setIsRateSubmitting] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)

    const [isCommentSubmitting, setIsCommentSubmitting] = useState(false)
    const [commentContent, setCommentContent] = useState<string>('')

    const [isCommentFetching, setIsCommentFetching] = useState(false)
    const [comments, setComments] = useState<CommentData[]>([])
    const [commentCount, setCommentCount] = useState(post.commentCount)
    const [commentCursor, setCommentCursor] = useState<string | null>(null)
    const [hasMoreComments, setHasMoreComments] = useState(true)

    const [selectedScores, setSelectedScores] = useState<
        Record<string, number>
    >(() => {
        const scores: Record<string, number> = {}

        post.images.forEach(image => {
            if (image.userScore !== null) {
                scores[image.id] = image.userScore
            }
        })

        return scores
    })

    const slideCount = post.images.length + 1

    const allScoresSelected =
        post.images.length > 0 &&
        post.images.every(image => selectedScores[image.id] !== undefined)

    const goToSlide = (index: number) => {
        const carousel = carouselRef.current

        if (!carousel || index < 0 || index >= slideCount) return

        carousel.scrollTo({
            left: index * carousel.clientWidth,
            behavior: window.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches ? "auto" : "smooth",
        })
    }

    const submitRatings = async () => {
        if (isRateSubmitting) return

        if (!canRate) {
            toast.error("Sign in to rate photos.")
            return
        }

        if (!allScoresSelected) {
            toast.error("Select a score for every photo.")
            return
        }

        setIsRateSubmitting(true)

        try {
            const response = await fetch("/api/post/rate-post", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    postId: post.id,
                    ratings: post.images.map(image => ({
                        imageId: image.id,
                        score: selectedScores[image.id],
                    })),
                }),
            })

            if (!response.ok) {
                const data = await response.json().catch(() => null)

                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to submit ratings."
                )
            }

            toast.success("Ratings submitted.")
            router.refresh()
        } catch (error) {
            toast.error("Failed to submit ratings.", {
                description: error instanceof Error
                    ? error.message
                    : String(error),
            })
        } finally {
            setIsRateSubmitting(false)
        }
    }

    async function deletePost() {
        if (!isOwner || isDeleting) return

        setIsDeleting(true)
        try {
            const response = await fetch("/api/post/delete-post", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ postId: post.id }),
            })

            if (!response.ok) {
                const data = await response.json().catch(() => null)
                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to delete post."
                )
            }

            toast.success("Post deleted.")
            router.replace(`/user?username=${encodeURIComponent(post.author.username)}`)
            router.refresh()
        } catch (error) {
            toast.error("Failed to delete post.", {
                description: error instanceof Error ? error.message : String(error),
            })
        } finally {
            setIsDeleting(false)
        }
    }

    async function submitComment() {
        if (isCommentSubmitting) return
        if (!commentContent.trim()) return
        setIsCommentSubmitting(true)
        try {

            const response = await fetch('/api/comment/create-comment', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    postId: post.id,
                    content: commentContent
                })
            })

            if (!response.ok) {
                const data = await response.json().catch(() => null)

                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to submit comment."
                )
            }

            const comment = await response.json()

            setComments(prev => [comment, ...prev])
            setCommentCount(comment.commentCount)

            toast.success("Comment submitted.")
            setCommentContent("")
            //yeni commenti ekle ekranda

        } catch (error) {
            toast.error('Failed to submit comment.', {
                description: error instanceof Error
                    ? error.message
                    : String(error)
            })
        }
        finally {
            setIsCommentSubmitting(false)
        }
    }

    async function fetchComments() {
        if (isCommentFetching || !hasMoreComments) return
        setIsCommentFetching(true)
        try {
            let response
            if (commentCursor) {
                response = await fetch(`/api/comment/fetch-comments?postId=${post.id}&cursor=${commentCursor}`,)
            } else {
                const params = new URLSearchParams({ postId: post.id })
                if (focusCommentId) params.set("commentId", focusCommentId)
                response = await fetch(`/api/comment/fetch-comments?${params}`,)

            }

            if (!response.ok) {
                const data = await response.json().catch(() => null)

                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to fetch comments."
                )
            }

            const data = await response.json()
            //post ekranında yeni yorum yazınca ilk yorum olarak görünüyor ama dbde son yorum olarak kaydediliyor. yeni yazılan yorum infscroll ile en alttan tekrar gelmesin diye newComments var
            setComments(prev => {
                const existingIds = new Set(prev.map(comment => comment.id))

                const newComments = data.responseComments.filter(
                    (comment: CommentData) => !existingIds.has(comment.id)
                )

                return [...prev, ...newComments]
            })
            setCommentCursor(data.responseCursor)
            setHasMoreComments(data.hasMore)


        } catch (error) {
            toast.error('Failed to fetch comments.', {
                description: error instanceof Error
                    ? error.message
                    : String(error)
            })
        }
        finally {
            setIsCommentFetching(false)
        }
    }

    async function sharePost() {
        try {
            const url = new URL("/post", window.location.origin)
            url.searchParams.set("postId", post.id)

            await navigator.clipboard.writeText(url.href)
            toast.success("URL copied.")
        } catch {
            toast.error("Failed to copy URL.")
        }
    }

    const commentsList = comments.map(comment => {

        return (
            <Comment
                key={comment.id}
                comment={comment}
                setComments={setComments}
                currentUser={currentUser}
                onCommentCountChange={setCommentCount}
                focusCommentId={focusCommentId}
                postId={post.id} />
        )
    })

    const commentsInfiniteScrollRef = useInfiniteScroll({
        loading: isCommentFetching,
        hasMore: hasMoreComments,
        onLoadMore: fetchComments
    })

    useEffect(() => {
        fetchComments()

    }, [post.id])

    useEffect(() => {
        if (!focusCommentId || focusedCommentRef.current === focusCommentId) return
        const element = document.getElementById(`post-comment-${focusCommentId}`)
        if (!element) return

        element.scrollIntoView({ block: "nearest", behavior: "auto" })
        focusedCommentRef.current = focusCommentId
    }, [comments, focusCommentId])



    return (
        <article className="mx-auto grid  w-full max-w-4xl grid-cols-1 md:grid-cols-2 overflow-hidden rounded-xl border bg-background">
            {/* Mevcut header, carousel, puanlama, navigation ve post mesajı burada */}
            <div className="min-w-0">


                <div
                    ref={carouselRef}
                    role="region"
                    aria-label="Post photos"
                    aria-roledescription="carousel"
                    tabIndex={0}
                    onScroll={event => {
                        const carousel = event.currentTarget

                        if (carousel.clientWidth === 0) return

                        setActiveSlide(
                            Math.max(
                                0,
                                Math.min(
                                    slideCount - 1,
                                    Math.round(
                                        carousel.scrollLeft / carousel.clientWidth
                                    )
                                )
                            )
                        )
                    }}
                    className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >

                    {/* merged image alanı, her section bütün scroll alanını kaplıyor -> merged img, rating ve submit rating */}
                    <section
                        role="group"
                        aria-roledescription="slide"
                        aria-label={`Overview, 1 of ${slideCount}`}
                        className="w-full min-w-0 shrink-0 snap-center snap-always"
                    >
                        <div className="relative">
                            {/* merged img*/}
                            <img
                                src={post.mergedImage.secureUrl}
                                alt="Combined photos"
                                width={post.mergedImage.width}
                                height={post.mergedImage.height}
                                draggable={false}
                                className="block h-auto w-full"
                            />
                            {/* score alanı */}
                            <div
                                className={`pointer-events-none absolute inset-0 flex ${post.direction === "horizontal"
                                    ? "flex-col"
                                    : "flex-row"
                                    }`}
                            >
                                {post.images.map(image => (
                                    <div
                                        key={image.id}
                                        className="relative min-h-0 min-w-0 flex-1"
                                    >
                                        <p
                                            className={`absolute m-0 text-xl font-bold ${scoreLocations[image.scoreLocation]
                                                }`}
                                            style={{
                                                color: image.scoreColor,
                                                textShadow:
                                                    "0 1px 4px rgba(0,0,0,0.7)",
                                            }}
                                        >
                                            {image.averageScore === null
                                                ? "—"
                                                : image.averageScore.toFixed(1)}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </div>
                        {/* verdiğin score ve submit rating alanı */}
                        <div className="space-y-3 p-4">
                            <div className="flex flex-wrap justify-center gap-4 text-sm">
                                {post.images.map((image, index) => (
                                    <button
                                        key={image.id}
                                        type="button"
                                        onClick={() => goToSlide(index + 1)}
                                        aria-label={`Rate photo ${index + 1}`}
                                        className="cursor-pointer rounded px-2 py-1 hover:bg-muted"
                                    >
                                        {index + 1}:{" "}
                                        <strong>
                                            {selectedScores[image.id] ?? "—"}
                                        </strong>
                                    </button>
                                ))}
                            </div>


                            {!canRate && (
                                <p className="text-sm text-muted-foreground">
                                    Sign in to rate photos.
                                </p>
                            )}
                        </div>
                    </section>
                    {/* ayrı olan fotoların alanı */}
                    {post.images.map((image, index) => (
                        <section
                            key={image.id}
                            role="group"
                            aria-roledescription="slide"
                            aria-label={`Photo ${index + 1}, ${index + 2} of ${slideCount}`}
                            className="w-full min-w-0 shrink-0 snap-center snap-always"
                        >
                            <div
                                className="flex items-center justify-center bg-black"
                                style={{
                                    aspectRatio:
                                        post.mergedImage.width /
                                        post.mergedImage.height,
                                }}
                            >
                                <img
                                    src={image.secureUrl}
                                    alt={`Photo ${index + 1}`}
                                    width={image.width}
                                    height={image.height}
                                    draggable={false}
                                    loading="lazy"
                                    className="h-full w-full object-contain"
                                />
                            </div>

                            <fieldset
                                disabled={!canRate || isRateSubmitting}
                                className="p-4"
                            >
                                <legend className="mx-auto px-1 pt-4 pb-0 text-center text-sm font-medium">
                                    Rate photo {index + 1}
                                </legend>

                                <div className="grid grid-cols-8 gap-1">
                                    {scoreOptions.map(score => (
                                        <label
                                            key={score}
                                            className="relative cursor-pointer"
                                        >
                                            <input
                                                type="radio"
                                                name={`rating-${post.id}-${image.id}`}
                                                value={score}
                                                checked={
                                                    selectedScores[image.id] === score
                                                }
                                                onChange={() =>
                                                    setSelectedScores(prev => ({
                                                        ...prev,
                                                        [image.id]: score,
                                                    }))
                                                }
                                                className="peer sr-only left-0 top-0"
                                            />

                                            <span
                                                className="flex h-10 items-center justify-center rounded-md border text-sm transition-colors peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-50"
                                            >
                                                {score}
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                        </section>
                    ))}
                </div>

                <nav
                    aria-label="Photo navigation"
                    className="flex items-center justify-between border-t px-4 py-2"
                >
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Previous slide"
                        onClick={() => goToSlide(activeSlide - 1)}
                        disabled={activeSlide === 0}
                    >
                        <ChevronLeft />
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={submitRatings}
                        disabled={
                            !canRate ||
                            !allScoresSelected ||
                            isRateSubmitting
                        }
                        className="h-8 rounded-full px-4 text-xs font-medium shadow-none"
                    >
                        {isRateSubmitting ? "Submitting..." : "Submit ratings"}
                    </Button>

                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Next slide"
                        onClick={() => goToSlide(activeSlide + 1)}
                        disabled={activeSlide === slideCount - 1}
                    >
                        <ChevronRight />
                    </Button>
                </nav>


            </div>

            <aside
                aria-label="Comments"
                className="relative h-[75dvh] min-h-[32rem] min-w-0 border-t md:h-auto md:min-h-0 md:border-l md:border-t-0"
            >

                <div className="absolute inset-0 flex min-h-0 flex-col">
                    <header className="flex shrink-0 items-center gap-2 border-b px-4 py-2 text-sm font-semibold">
                        <Link
                            href={`/user?username=${encodeURIComponent(post.author.username)}`}
                            className="flex min-w-0 items-center gap-2"
                        >
                            <div className="size-6 shrink-0 overflow-hidden rounded-full">
                                {post.author.image ? (
                                    <CldImage
                                        src={post.author.image}
                                        width={24}
                                        height={24}
                                        crop="fill"
                                        alt={`${post.author.username} profile picture`}
                                        className="h-full w-full object-cover rounded-full"
                                    />
                                ) : (
                                    <Image
                                        src={getProfileImageSource(post.author.username)}
                                        width={24}
                                        height={24}
                                        alt={`${post.author.username} profile picture`}
                                        className="h-full w-full object-cover rounded-full"
                                    />
                                )}
                            </div>
                            <span className="min-w-0 truncate">
                                {post.author.username}
                            </span>
                        </Link>
                        {isOwner && (
                            <div className="ml-auto shrink-0">
                                <DropdownMenu modal={false}>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            aria-label="Post options"
                                            disabled={isDeleting}
                                        >
                                            <MoreHorizontal size={18} />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-40">
                                        <DropdownMenuItem
                                            variant="destructive"
                                            disabled={isDeleting}
                                            onSelect={() => void deletePost()}
                                        >
                                            <Trash2 size={16} />
                                            {isDeleting ? "Deleting..." : "Delete Post"}
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        )}
                    </header>

                    {post.content && (
                        <p className="whitespace-pre-wrap break-words border-b p-4 text-sm">
                            {post.content}
                        </p>
                    )}

                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
                        {/* Yorumlar ve açılan cevaplar burada */}

                        {comments.length > 0 &&
                            commentsList}
                        {isCommentFetching && (
                            <div
                                role="status"
                                className={`flex items-center justify-center gap-2 text-sm text-muted-foreground ${
                                    comments.length === 0 ? "min-h-full" : "py-4"
                                }`}
                            >
                                <LoaderCircle
                                    className="size-5 animate-spin motion-reduce:animate-none"
                                    aria-hidden="true"
                                />
                                <span>Loading comments...</span>
                            </div>
                        )}
                        {hasMoreComments &&
                            <div ref={commentsInfiniteScrollRef}>
                            </div>
                        }
                    </div>

                    <div className="shrink-0 border-t p-3">
                        <label
                            htmlFor={`comment-${post.id}`}
                            className="sr-only"
                        >
                            Write a comment
                        </label>

                        <textarea
                            id={`comment-${post.id}`}
                            value={commentContent}
                            onChange={e => setCommentContent(e.currentTarget.value)}
                            disabled={isCommentSubmitting}
                            maxLength={200}
                            placeholder="Write a comment..."
                            rows={1}
                            className="block field-sizing-content w-full p-2 text-sm leading-5 border rounded-md min-h-[calc(1lh+16px)] max-h-[calc(3lh+16px)] resize-none overflow-y-auto"
                        />

                        <div className="mt-2 flex items-center gap-2">
                            <span
                                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"
                                title={`${post.raterCount} people rated this post`}
                                aria-label={`${post.raterCount} people rated this post`}
                            >
                                {post.raterCount}
                                <Star size={16} aria-hidden="true" />
                            </span>

                            <span
                                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"
                                title={`${commentCount} comments`}
                                aria-label={`${commentCount} comments`}
                            >
                                {commentCount}
                                <MessageCircle size={16} aria-hidden="true" />
                            </span>

                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="rounded-full"
                                aria-label="Copy post URL"
                                title="Share"
                                onClick={() => void sharePost()}
                            >
                                <Share2 size={16} />
                            </Button>

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => submitComment()}
                                disabled={isCommentSubmitting}
                                className="ml-auto h-8 rounded-full px-3 text-xs font-medium shadow-none"
                            >
                                {isCommentSubmitting ? "Sending..." : "Send"}
                            </Button>
                        </div>
                    </div>
                </div>
            </aside>

        </article >
    )
}
