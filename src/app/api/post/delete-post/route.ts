import { auth } from "@/lib/auth"
import prisma from "@/lib/prisma"
import { v2 as cloudinary } from "cloudinary"
import { z } from "zod"

export const runtime = "nodejs"

cloudinary.config({
    cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
    api_key: process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
})

const deletePostSchema = z.object({
    postId: z.string().trim().min(1),
})

export async function DELETE(req: Request) {
    try {
        const session = await auth.api.getSession({ headers: req.headers })
        if (!session) {
            return Response.json({ error: "Sign in to delete a post." }, { status: 401 })
        }

        let body: unknown
        try {
            body = await req.json()
        } catch {
            return Response.json({ error: "Request body must be valid JSON." }, { status: 400 })
        }

        const parsed = deletePostSchema.safeParse(body)
        if (!parsed.success) {
            return Response.json({ error: "Invalid post ID." }, { status: 400 })
        }

        // Postun giriş yapan kullanıcıya ait olduğunu kontrol eder ve görsel kimliklerini alır.
        const post = await prisma.post.findFirst({
            where: {
                id: parsed.data.postId,
                authorId: session.user.id,
            },
            select: {
                mergedImage: { select: { publicId: true } },
                images: { select: { publicId: true } },
            },
        })

        if (!post) {
            return Response.json({ error: "Post not found." }, { status: 404 })
        }

        // Silme sırasında da sahiplik şartını korur; ilişkili kayıtlar Cascade ile silinir.
        const deleted = await prisma.post.deleteMany({
            where: {
                id: parsed.data.postId,
                authorId: session.user.id,
            },
        })

        if (deleted.count === 0) {
            return Response.json({ error: "Post not found." }, { status: 404 })
        }

        const publicIds = new Set(post.images.map(image => image.publicId))
        if (post.mergedImage) publicIds.add(post.mergedImage.publicId)

        // Post silindikten sonra Cloudinary dosyalarını temizler.
        // Temizlik hatası, veritabanında tamamlanmış silme işlemini başarısız göstermez.
        await Promise.all(Array.from(publicIds).map(async publicId => {
            try {
                const result = await cloudinary.uploader.destroy(publicId, {
                    resource_type: "image",
                    invalidate: true,
                })
                if (result.result !== "ok" && result.result !== "not found") {
                    throw new Error("Cloudinary image cleanup failed.")
                }
            } catch (error) {
                //silinmeyen resimlerin publicId'lerini loglayıp sakla, sonra heposini tekrar sil.
                console.error("Deleted post image cleanup failed:", { publicId, error })
            }
        }))

        return Response.json({ success: true })
    } catch (error) {
        console.error("Failed to delete post:", error)
        return Response.json({ error: "Failed to delete post." }, { status: 500 })
    }
}
