import { auth } from "@/lib/auth"
import prisma from "@/lib/prisma"

const commentSelect = {
    id: true,
    authorId: true,
    content: true,
    createdAt: true,
    parentId: true,
    postId: true,
    author: { select: { username: true, image: true } },
    _count: { select: { replies: true } },
} as const

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url)
        const postId = searchParams.get('postId')
        const parentId = searchParams.get('parentId')
        const cursor = searchParams.get('cursor')
        const focusCommentId = searchParams.get('commentId')

        if (typeof postId !== "string" || postId.trim() === '') {
            return Response.json(
                { error: 'postId missing' },
                { status: 400 }
            )
        }
        if (cursor !== null && cursor.trim() === '') {
            return Response.json(
                { error: 'Invalid cursor.' },
                { status: 400 }
            )
        }
        if (focusCommentId !== null && (!focusCommentId.trim() || focusCommentId.length > 128)) {
            return Response.json({ error: "Invalid comment ID." }, { status: 400 })
        }

        const session = await auth.api.getSession({
            headers: req.headers,
        })

        const userId = session?.user.id ?? null

        const post = await prisma.post.findFirst({
            where: {
                id: postId,
                OR: [
                    { visibility: "public" },
                    ...(userId ? [{ authorId: userId }] : []),
                ],
            },
            select: { id: true },
        })

        if (!post) {
            return Response.json(
                { error: "Post not found." },
                { status: 404 }
            )
        }

        const take = 10
        const comments = await prisma.comment.findMany({
            where: {
                postId,
                parentId,
            },
            orderBy: [
                { createdAt: "asc" },
                { id: "asc" },
            ],
            cursor: cursor ? { id: cursor } : undefined,
            skip: cursor ? 1 : 0,
            take: take + 1,
            select: commentSelect,
        })

        if (comments.length === 0) {
            return Response.json({
                hasMore: false,
                responseComments: [],
                responseCursor: null,
            })
        }

        const hasMore = comments.length > take
        const responseComments = comments.slice(0, take)
        const responseCursor = hasMore ? (responseComments.at(-1)?.id ?? null) : null

        // Hedef yanıta kadar olan dalı yükle; normal sayfalama cursor'u değişmez.
        const focusedPath: typeof responseComments = []
        if (focusCommentId && !cursor && !parentId) {
            let currentId: string | null = focusCommentId

            while (currentId && focusedPath.length < 4) {
                const focusedComment: (typeof responseComments)[number] | null = responseComments.find(comment => comment.id === currentId)
                    ?? await prisma.comment.findFirst({
                        where: { id: currentId, postId },
                        select: commentSelect,
                    })

                if (!focusedComment) break
                focusedPath.unshift(focusedComment)
                currentId = focusedComment.parentId
            }

            if (currentId !== null) focusedPath.length = 0

            const root = focusedPath[0]
            if (root && !responseComments.some(comment => comment.id === root.id)) {
                responseComments.unshift(root)
            }
        }

        const rootIds = new Set(responseComments.map(comment => comment.id))
        const commentsToEdit = [
            ...responseComments,
            ...focusedPath.filter(comment => !rootIds.has(comment.id)),
        ]

        //CommentReaction kısmı
        const commentReactions = await prisma.commentReaction.groupBy({
            by: ["commentId", "type"],
            where: {
                commentId: {
                    in: commentsToEdit.map(comment => comment.id),
                },
            },
            _count: {
                _all: true,
            },
        })

        // example of commentReactions return
        //         [
        //             { commentId: "id1", type: "like", _count: { _all: 4 } },
        //             { commentId: "id1", type: "dislike", _count: { _all: 2 } },
        //             { commentId: "id2", type: "like", _count: { _all: 1 } },
        // ]

        //map ile commentin son halini hazırlama kısmı
        const editedResponseComments = commentsToEdit.map(comment => {
            let likeCount = 0
            let dislikeCount = 0
            commentReactions.forEach(reaction => {
                if (comment.id === reaction.commentId) {
                    if (reaction.type === 'like') {
                        likeCount = reaction._count._all
                    }
                    else {
                        dislikeCount = reaction._count._all
                    }
                }
            })

            return (
                {
                    ...comment,
                    replyCount: comment._count.replies,
                    likeCount,
                    dislikeCount
                }
            )
        })

        type CommentNode = (typeof editedResponseComments)[number] & { replies?: CommentNode[] }
        const commentById = new Map<string, CommentNode>(
            editedResponseComments.map(comment => [comment.id, comment])
        )

        for (let index = 0; index < focusedPath.length - 1; index++) {
            const parent = commentById.get(focusedPath[index].id)
            const child = commentById.get(focusedPath[index + 1].id)
            if (parent && child) parent.replies = [child]
        }

        return Response.json(
            {
                hasMore,
                responseComments: responseComments.map(comment => commentById.get(comment.id)),
                responseCursor
            },
            { status: 200 }
        )

    }
    catch (error) {
        console.error("Failed to fetch comments:", error)

        return Response.json(
            { error: "Failed to fetch comments." },
            { status: 500 }
        )
    }
}
