"use client"

import { Dispatch, SetStateAction, useEffect, useId, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { CldImage } from "next-cloudinary"
import { ChevronDown, MoreHorizontal, ThumbsDown, ThumbsUp, Trash2, UserRound } from "lucide-react"
import { Button } from "@/_components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/_components/ui/dropdown-menu"
import { getProfileImageSource } from "@/utils/user-image-letter"
import { toast } from "sonner"

interface CommentUser {
    username: string
    image?: string | null
}

export interface CommentData {
    id: string
    authorId: string
    author: CommentUser
    postId: string
    content: string
    createdAt: string
    likeCount: number
    dislikeCount: number
    parentId?: string | null
    replies?: CommentData[]
    replyCount: number
}

interface CommentProps {
    focusCommentId?: string
    comment: CommentData
    setComments: Dispatch<SetStateAction<CommentData[]>>
    currentUser?: (CommentUser & { id: string }) | null
    depth?: number
    postId: string
    onCommentCountChange?: (count: number) => void
}

function getTimeLabel(createdAt: string) {
    const seconds = Math.round(
        (new Date(createdAt).getTime() - Date.now()) / 1000
    )

    const formatter = new Intl.RelativeTimeFormat("en", {
        numeric: "auto",
    })

    if (Math.abs(seconds) >= 31536000) {
        return formatter.format(Math.trunc(seconds / 31536000), "year")
    }

    if (Math.abs(seconds) >= 2592000) {
        return formatter.format(Math.trunc(seconds / 2592000), "month")
    }

    if (Math.abs(seconds) >= 86400) {
        return formatter.format(Math.trunc(seconds / 86400), "day")
    }

    if (Math.abs(seconds) >= 3600) {
        return formatter.format(Math.trunc(seconds / 3600), "hour")
    }

    return formatter.format(Math.trunc(seconds / 60), "minute")
}

export default function Comment({
    comment,
    setComments,
    currentUser,
    depth = 0,
    postId,
    onCommentCountChange,
    focusCommentId,
}: CommentProps) {
    const contentId = useId()
    const replyInputId = useId()
    const contentRef = useRef<HTMLParagraphElement>(null)

    const [expanded, setExpanded] = useState(false)
    const [hasOverflow, setHasOverflow] = useState(false)
    const [replyOpen, setReplyOpen] = useState(false)
    const [replyContent, setReplyContent] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)

    const [repliesOpen, setRepliesOpen] = useState(
        () => Boolean(focusCommentId && comment.replies?.length)
    )
    const repliesId = useId()
    const replies = comment.replies ?? []

    const [isRepliesFetching, setIsRepliesFetching] = useState(false)
    const [repliesCursor, setRepliesCursor] = useState<string | null>(null)
    const [hasMoreReplies, setHasMoreReplies] = useState(true)
    const [repliesLoaded, setRepliesLoaded] = useState(false)

    const [isReplyDeleting, setIsReplyDeleting] = useState(false)



    const repliesContent = replies.length > 0 && (depth >= 3 || repliesOpen) && (
        <div id={repliesId} className="space-y-4 pt-3">
            {replies.map(reply => (
                <Comment
                    key={reply.id}
                    comment={reply}
                    setComments={setComments}
                    depth={depth + 1}
                    currentUser={currentUser}
                    postId={postId}
                    onCommentCountChange={onCommentCountChange}
                    focusCommentId={focusCommentId}
                />
            ))}
        </div>
    )


    async function fetchReplies() {
        if (isRepliesFetching || !hasMoreReplies) return
        setIsRepliesFetching(true)
        try {
            let response
            if (repliesCursor) {
                response = await fetch(`/api/comment/fetch-comments?postId=${comment.postId}&cursor=${repliesCursor}&parentId=${comment.id}`,)
            } else {
                response = await fetch(`/api/comment/fetch-comments?postId=${comment.postId}&parentId=${comment.id}`,)

            }

            if (!response.ok) {
                const data = await response.json().catch(() => null)

                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to fetch replies."
                )
            }

            const data = await response.json()

            const updateRepliesRecursiveForFetch = (currentComments: CommentData[], fetchedReplies: CommentData[], parentCommentId: any) => {
                const response: any = currentComments.map((comment: any) => {
                    if (comment.id === parentCommentId) {
                        const existingReplies: CommentData[] = comment.replies ?? []
                        // Mevcut cevaplarla aynı ID'ye sahip olanları gelen listeden çıkar.
                        const newReplies = fetchedReplies.filter(
                            (reply: CommentData) =>
                                !existingReplies.some(existing => existing.id === reply.id)
                        )

                        return {
                            ...comment,
                            replies: [...existingReplies, ...newReplies],
                        }
                    }
                    if (!comment.replies || comment.replies.length === 0) {
                        return comment
                    }
                    return (
                        {
                            ...comment,
                            replies: updateRepliesRecursiveForFetch(comment.replies, fetchedReplies, parentCommentId)
                        }
                    )
                })
                return (
                    response
                )
            }

            setComments(prev => updateRepliesRecursiveForFetch(prev, data.responseComments, comment.id))
            setRepliesCursor(data.responseCursor)
            setHasMoreReplies(data.hasMore)
            // İlk sayfa başarıyla çekildi; tekrar açılışta yeniden çekilmeyecek.
            setRepliesLoaded(true)

        } catch (error) {
            toast.error('Failed to fetch replies.', {
                description: error instanceof Error
                    ? error.message
                    : String(error)
            })
        }
        finally {
            setIsRepliesFetching(false)
        }
    }

    const submitReply = async () => {
        const content = replyContent.trim()
        if (!content || isSubmitting) return
        setIsSubmitting(true)
        try {
            const response = await fetch(`/api/comment/create-comment`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    postId: postId,
                    content: replyContent,
                    parentId: depth > 2 ? comment.parentId : comment.id,
                    replyToCommentId: comment.id,
                })
            })

            if (!response.ok) {
                const data = await response.json().catch(() => null)

                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to submit reply."
                )
            }

            const data = await response.json()

            //reply create'leyince yorumun reply sayısı 1 arttığı için replyCount da +1
            const updateRepliesRecursiveForCreate = (currentComments: CommentData[], submitedReply: CommentData, parentCommentId: string) => {
                const response: any = currentComments.map((comment: any) => {
                    if (comment.id === parentCommentId) {
                        return (
                            {
                                ...comment,
                                replies: [submitedReply, ...(comment.replies ?? [])],
                                replyCount: comment.replyCount + 1
                            }
                        )
                    }
                    if (!comment.replies || comment.replies.length === 0) {
                        return comment
                    }
                    return (
                        {
                            ...comment,
                            replies: updateRepliesRecursiveForCreate(comment.replies, submitedReply, parentCommentId)
                        }
                    )
                })
                return (
                    response
                )
            }

            setComments(prev => updateRepliesRecursiveForCreate(prev, data, data.parentId))
            onCommentCountChange?.(data.commentCount)

            if (depth < 3) {
                setRepliesOpen(true)

                // İlk sayfa yüklenmediyse cevapları, cursor ve hasMore bilgisini çek.
                if (!repliesLoaded) {
                    void fetchReplies()
                }
            }

            setReplyContent("")
            setReplyOpen(false)
            toast.success("Reply submitted.")
        } catch (error) {
            toast.error("Failed to send reply.", {
                description: error instanceof Error
                    ? error.message
                    : String(error),
            })
        } finally {
            setIsSubmitting(false)
        }
    }

    const deleteComment = async () => {
        if (isReplyDeleting || isSubmitting) return
        setIsReplyDeleting(true)

        try {
            const response = await fetch(`/api/comment/delete-comment`, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    postId: postId,
                    commentId: comment.id
                })
            })

            if (!response.ok) {
                const data = await response.json().catch(() => null)

                throw new Error(
                    typeof data?.error === "string"
                        ? data.error
                        : "Failed to delete reply."
                )
            }

            const data = await response.json()

            const updateRepliesRecursiveForDelete = (currentComments: CommentData[], deletingCommentId: string): CommentData[] => {

                const filteredCurrentComments = currentComments.filter(comment => {

                    return (
                        comment.id !== deletingCommentId
                    )
                })

                if (filteredCurrentComments.length === 0) return []
                const response: CommentData[] = filteredCurrentComments.map((comment: CommentData) => {
                    if (currentComments.length !== filteredCurrentComments.length) {
                        return comment
                    }
                    //replies içindeyse silincek yorum -> parent replyCount şimdiden azaltıyorum -> reply içinde uğraştırmasın
                    if (comment.replies && comment.replies.length > 0 && comment.replies.some((comment: CommentData) => comment.id === deletingCommentId))
                        return {
                            ...comment,
                            replyCount: Math.max(0, comment.replyCount - 1),
                            replies: updateRepliesRecursiveForDelete(comment.replies, deletingCommentId)
                        }

                    if (!comment.replies || comment.replies.length === 0) {
                        return comment
                    }
                    return (
                        {
                            ...comment,
                            replies: updateRepliesRecursiveForDelete(comment.replies, deletingCommentId)
                        }
                    )
                })
                return response
            }

            setComments(prev => updateRepliesRecursiveForDelete(prev, comment.id))
            onCommentCountChange?.(data.commentCount)

            toast.success("Comment deleted.")
        } catch (error) {
            toast.error("Failed to delete reply.", {
                description: error instanceof Error
                    ? error.message
                    : String(error),
            })
        } finally {
            setIsReplyDeleting(false)
        }
    }


    useEffect(() => {
        const element = contentRef.current
        if (!element) return

        const observer = new ResizeObserver(() => {
            const lineHeight = Number.parseFloat(
                getComputedStyle(element).lineHeight
            )

            setHasOverflow(element.scrollHeight > lineHeight * 4 + 1)
        })

        observer.observe(element)

        return () => observer.disconnect()
    }, [comment.content])

    return (
        <div id={`post-comment-${comment.id}`} className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)] items-start gap-x-2  text-black">
            <div className="relative size-6">
                {comment.parentId && (
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 -left-[20px] h-[12px] w-[20px] rounded-bl-xl border-b border-l border-zinc-400"
                    >
                        {/* pp çentik */}
                    </div>
                )}
                <Link
                    href={`/user?username=${encodeURIComponent(comment.author.username)}`}
                    className="block h-full w-full overflow-hidden rounded-full"
                >
                    {comment.author.image ? (
                        <CldImage
                            src={comment.author.image}
                            width={24}
                            height={24}
                            crop="fill"
                            alt={`${comment.author.username} profile picture`}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <img
                            src={getProfileImageSource(comment.author.username)}
                            width={24}
                            height={24}
                            alt={`${comment.author.username} profile picture`}
                            className="h-full w-full object-cover"
                        />
                    )}
                </Link>

            </div>

            <div className="min-w-0  relative">
                {/* sol çizgi */}
                {depth < 3 && comment.replyCount > 0 && (
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -left-[20px] top-[26px] bottom-[16px] w-[20px] rounded-bl-xl border-b border-l border-zinc-400"
                    />
                )}
                <div className="flex min-w-0 items-center gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                        <Link
                            href={`/user?username=${encodeURIComponent(comment.author.username)}`}
                            className="text-sm font-semibold"
                        >
                            @{comment.author.username}
                        </Link>

                        <time
                            dateTime={comment.createdAt}
                            title={new Date(comment.createdAt).toLocaleString()}
                            className="text-xs text-zinc-500"
                        >
                            {getTimeLabel(comment.createdAt)}
                        </time>
                    </div>
                    {currentUser && comment.authorId === currentUser.id && (
                        <div className="ml-auto shrink-0">
                            <DropdownMenu modal={false}>
                                <DropdownMenuTrigger asChild>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-xs"
                                        aria-label="Comment options"
                                    >
                                        <MoreHorizontal size={16} />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-40">
                                    <DropdownMenuItem variant="destructive"
                                        disabled={isReplyDeleting || isSubmitting}
                                        onSelect={() => void deleteComment()}
                                    >
                                        <Trash2 size={16} />
                                        {isReplyDeleting ? "Deleting..." : "Delete Comment"}
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    )}
                </div>
                <div className="relative mt-1">
                    <p
                        ref={contentRef}
                        id={contentId}
                        className={`whitespace-pre-wrap text-sm leading-5 [overflow-wrap:anywhere] ${expanded ? "" : "line-clamp-4"
                            }`}
                    >
                        {comment.content}
                    </p>

                    {hasOverflow && !expanded && (
                        <button
                            type="button"
                            aria-expanded={false}
                            aria-controls={contentId}
                            onClick={() => setExpanded(true)}
                            className="absolute bottom-0 right-0 cursor-pointer bg-gradient-to-l from-white via-white to-transparent pl-6 text-sm font-medium leading-5 text-blue-600 hover:text-blue-800"
                        >
                            … Show more
                        </button>
                    )}
                </div>

                {expanded && hasOverflow && (
                    <button
                        type="button"
                        aria-expanded={true}
                        aria-controls={contentId}
                        onClick={() => setExpanded(false)}
                        className="mt-1 cursor-pointer text-sm font-medium text-blue-600 hover:text-blue-800"
                    >
                        Show less
                    </button>
                )}

                <div className="mt-2 flex items-center gap-4 text-xs text-zinc-600">
                    <div className="flex items-center gap-1">
                        <span>{comment.likeCount}</span>

                        <button
                            type="button"
                            aria-label="Like comment"
                            className="cursor-pointer rounded-full p-1.5 hover:bg-zinc-100"
                        >
                            <ThumbsUp size={16} />
                        </button>
                    </div>

                    <div className="flex items-center gap-1">
                        <span>{comment.dislikeCount}</span>

                        <button
                            type="button"
                            aria-label="Dislike comment"
                            className="cursor-pointer rounded-full p-1.5 hover:bg-zinc-100"
                        >
                            <ThumbsDown size={16} />
                        </button>
                    </div>

                    <button
                        type="button"
                        aria-expanded={replyOpen}
                        aria-controls={replyInputId}
                        onClick={() => setReplyOpen(true)}
                        className="cursor-pointer rounded-full px-3 py-1.5 font-medium text-black hover:bg-zinc-100"
                    >
                        Reply
                    </button>
                </div>

                {replyOpen && (
                    <div className="mt-3">
                        <div className="grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-2">
                            <div className="size-5 shrink-0 overflow-hidden rounded-full">
                                {currentUser?.image ? (
                                    <CldImage
                                        src={currentUser.image}
                                        width={20}
                                        height={20}
                                        crop="fill"
                                        alt="Your profile picture"
                                        className="h-full w-full object-cover"
                                    />
                                ) : currentUser ? (
                                    <Image
                                        src={getProfileImageSource(currentUser.username)}
                                        width={20}
                                        height={20}
                                        alt="Your profile picture"
                                        className="h-full w-full object-cover"
                                    />
                                ) : (
                                    <UserRound
                                        size={20}
                                        className="text-zinc-500"
                                    />
                                )}
                            </div>

                            <div className="min-w-0">
                                <label
                                    htmlFor={replyInputId}
                                    className="sr-only"
                                >
                                    Write a reply
                                </label>

                                <textarea
                                    id={replyInputId}
                                    autoFocus
                                    rows={1}
                                    value={replyContent}
                                    disabled={isSubmitting}
                                    maxLength={200}
                                    placeholder={`Reply to @${comment.author.username}...`}
                                    onChange={event => {
                                        const input = event.currentTarget

                                        setReplyContent(input.value)

                                        input.style.height = "auto"
                                        input.style.height = `${Math.min(
                                            input.scrollHeight + 2,
                                            138
                                        )}px`
                                    }}
                                    className="block max-h-[138px] w-full resize-none overflow-y-auto rounded-md border border-zinc-300 p-2 text-sm leading-5 outline-none focus:border-blue-500 disabled:opacity-50"
                                />
                            </div>

                            <div className="col-start-2 mt-2 flex justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={isSubmitting}
                                    onClick={() => {
                                        setReplyOpen(false)
                                        setReplyContent("")
                                    }}
                                >
                                    Cancel
                                </Button>

                                <Button
                                    type="button"
                                    onClick={submitReply}
                                    disabled={
                                        !replyContent.trim() ||
                                        isSubmitting
                                    }
                                >
                                    {isSubmitting ? "Sending..." : "Reply"}
                                </Button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Çocuk yorum bir sütun içeriden başlar */}
                {depth < 3 && repliesContent}

                {depth < 3 && repliesOpen && hasMoreReplies &&
                    (repliesLoaded || (Boolean(focusCommentId) && replies.length < comment.replyCount)) && (
                    <div className="mt-2">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isRepliesFetching}
                            onClick={() => void fetchReplies()}
                            className="text-blue-600 hover:bg-blue-50 hover:text-blue-800"
                        >
                            {isRepliesFetching ? "Loading..." : "Show More"}
                        </Button>
                    </div>
                )}

                {depth < 3 && comment.replyCount > 0 && (
                    <Button
                        type="button"
                        size="sm"
                        aria-expanded={repliesOpen}
                        aria-controls={repliesId}
                        onClick={() => {
                            // Kapalı liste açılıyorsa ve henüz yüklenmediyse cevapları çek.
                            if (!repliesOpen && !repliesLoaded) {
                                void fetchReplies()
                            }

                            setRepliesOpen(prev => !prev)
                        }}
                        className="relative mt-2 h-8 w-fit gap-1 rounded-full bg-blue-600 px-3 text-xs font-medium text-white shadow-sm transition-colors hover:bg-blue-700 active:bg-blue-800 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
                    >
                        <ChevronDown
                            size={14}
                            className={`transition-transform ${repliesOpen ? "rotate-180" : ""
                                }`}
                        />

                        {repliesOpen ? "Hide Replies" : `Show Replies (${comment.replyCount})`}
                    </Button>
                )}


            </div>

            {/* Çocuk yorum iki sütunu kapsar, girinti artmaz */}
            {depth >= 3 && replies.length > 0 && (
                <div className="col-span-2 min-w-0">
                    {repliesContent}
                </div>
            )}
        </div>
    )
}

