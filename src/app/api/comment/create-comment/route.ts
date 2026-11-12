import { auth } from "@/lib/auth";
import { z } from "zod"
import prisma from "@/lib/prisma"
import { RequestError } from "@/utils/classes/RequestError";

const commentSchema = z.object({
    postId: z.string().trim().min(1),
    content: z.string().trim().min(1).max(200),
    parentId: z.string().trim().min(1).nullish()
})

export async function POST(req: Request) {
    try {
        const session = await auth.api.getSession({
            headers: req.headers,
        })
        if (!session) {
            return Response.json(
                { error: "Sign in to comment." },
                { status: 401 }
            )
        }

        let body: unknown

        try {
            body = await req.json()
        } catch {
            return Response.json(
                { error: "Request body must be valid JSON." },
                { status: 400 }
            )
        }

        const parsed = commentSchema.safeParse(body)
        if (!parsed.success) {
            return Response.json(
                {
                    error: 'Invalid comment.',
                    details: z.treeifyError(parsed.error)
                },
                { status: 400 }
            )
        }
        const { postId, content, parentId } = parsed.data
        const userId = session.user.id

        const comment = await prisma.$transaction(async tx => {

            const post = await tx.post.findFirst({
                where: {
                    id: postId,
                    OR: [
                        { visibility: 'public' },
                        { authorId: userId }
                    ]
                },
                select: {
                    id: true
                }
            })

            if (!post) {
                throw new RequestError("Post not found.", 404)

            }


            if (parentId) {
                let i = 0
                let currentParentId = parentId
                while (currentParentId !== null && i < 4) {

                    i++
                    const parentComment: any = await tx.comment.findFirst({
                        where: {
                            id: currentParentId,
                            postId,
                        },
                        select: {
                            id: true,
                            parentId: true,
                        },
                    })

                    if (parentComment === null) {
                        throw new RequestError("Parent comment missing.", 404)
                    }

                    currentParentId = parentComment.parentId

                    // i=1ken parentId ile arama yapınca 2.reply'ı buluyor.
                    // i=2ken parentId ile arama yapınca 1.reply'ı buluyor.
                    // i=3ken parentId ile arama yapınca ana yorumu buluyor.
                    // ana yorum prisma findFirst renponse'da parentId  hala bulunuyosa demek ki frontendden gelen parentId'nin yorumu 3.reply yani depth > 3 seviye bir yorum.
                    // kullanıcı frontend kodunda değişiklik yapmış o yüzden direkt hata fırlatıyor.
                    if (i == 3 && parentComment.parentId !== null) {
                        throw new RequestError("Parent comment depth > 3 error.", 404)
                    }
                }

            }

            return await tx.comment.create({
                data: {
                    content,
                    postId,
                    authorId: userId,
                    parentId: parentId ?? null
                }
            })
        })

        return Response.json(
            {
                ...comment,
                author: {
                    username: session.user.username,
                    image: session.user.image ?? null,
                },
                likeCount: 0,
                dislikeCount: 0,
                replyCount: 0,
                replies: []
            },
            { status: 201 }
        )

    } catch (error) {
        if (error instanceof RequestError) {
            return Response.json(
                { error: error.message },
                { status: error.status }
            )
        }

        console.error(error)

        return Response.json(
            { error: 'Failed to create comment.' },
            { status: 500 }
        )
    }
}