import { auth } from "@/lib/auth"
import prisma from "@/lib/prisma"
import { z } from "zod"

const deleteCommentSchema = z.object({
    postId: z.string().trim().min(1),
    commentId: z.string().trim().min(1),
})

export async function DELETE(req: Request) {
    try {
        const session = await auth.api.getSession({ headers: req.headers })
        if (!session) {
            return Response.json({ error: "Sign in to delete a comment." }, { status: 401 })
        }

        let body: unknown
        try {
            body = await req.json()
        } catch {
            return Response.json({ error: "Request body must be valid JSON." }, { status: 400 })
        }

        const parsed = deleteCommentSchema.safeParse(body)
        if (!parsed.success) {
            return Response.json({ error: "Invalid post or comment ID." }, { status: 400 })
        }

        const result = await prisma.$transaction(async tx => {
            const deleted = await tx.comment.deleteMany({
                where: {
                    id: parsed.data.commentId,
                    postId: parsed.data.postId,
                    authorId: session.user.id,
                },
            })

            if (deleted.count === 0) return null

            // Cascade ile silinen cevaplardan sonra kalan toplamı alır.
            const commentCount = await tx.comment.count({
                where: { postId: parsed.data.postId },
            })

            return { success: true, commentCount }
        })

        if (!result) {
            return Response.json({ error: "Comment not found." }, { status: 404 })
        }

        return Response.json(result)
    } catch (error) {
        console.error("Failed to delete comment:", error)
        return Response.json({ error: "Failed to delete comment." }, { status: 500 })
    }
}
