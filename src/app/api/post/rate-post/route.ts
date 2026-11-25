import { auth } from "@/lib/auth"
import prisma from "@/lib/prisma"
import { getPostRaterCounts } from "@/lib/post/get-rater-counts"
import type { PostRatingResult } from "@/types/post"
import { RequestError } from "@/utils/classes/RequestError"
import { z } from "zod"
import { randomUUID } from "node:crypto"
import type { RatingNotification } from "@/types/notification"

export const runtime = "nodejs"

const ratingSchema = z.object({
    postId: z.string().min(1),
    ratings: z.array(
        z.object({
            imageId: z.string().min(1),
            score: z.number().int().min(1).max(8),
        })
    ).min(1).max(3),
})


export async function POST(req: Request) {
    try {
        // Oy veren kullanıcı istemciden değil, oturumdan belirlenir.
        const session = await auth.api.getSession({
            headers: req.headers,
        })

        if (!session) {
            return Response.json(
                { error: "Sign in to rate photos." },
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

        const parsed = ratingSchema.safeParse(body)

        if (!parsed.success) {
            return Response.json(
                {
                    error: "Invalid ratings.",
                    details: z.treeifyError(parsed.error),
                },
                { status: 400 }
            )
        }

        const { postId, ratings } = parsed.data
        const userId = session.user.id

        // Aynı fotoğrafın istekte birden fazla kez gönderilmesini engeller.
        const imageIds = new Set(ratings.map(rating => rating.imageId))

        if (imageIds.size !== ratings.length) {
            return Response.json(
                { error: "Each photo can appear only once." },
                { status: 400 }
            )
        }

        await prisma.$transaction(async tx => {
            // Gizli gönderiye yalnızca sahibinin erişmesine izin verir.
            const post = await tx.post.findFirst({
                where: {
                    id: postId,
                    OR: [
                        { visibility: "public" },
                        { authorId: userId },
                    ],
                },
                select: {
                    authorId: true,
                    images: {
                        select: {
                            id: true,
                        },
                    },
                },
            })

            if (!post) {
                throw new RequestError("Post not found.", 404)
            }

            // Gönderinin bütün fotoğraflarına tam birer oy gönderilmelidir.
            const matchesPost =
                post.images.length === ratings.length &&
                post.images.every(image => imageIds.has(image.id))

            if (!matchesPost) {
                throw new RequestError(
                    "Submit one rating for every photo in this post.",
                    400
                )
            }

            // Aynı kullanıcıdan eşzamanlı istekler gelse de yalnız ilk işlem yeni oy oluşturur.
            const orderedRatings = [...ratings].sort((a, b) => (
                a.imageId < b.imageId ? -1 : a.imageId > b.imageId ? 1 : 0
            ))
            const createdRatings = await tx.imageRating.createMany({
                data: orderedRatings.map(rating => ({
                    userId,
                    imageId: rating.imageId,
                    score: rating.score,
                })),
                skipDuplicates: true,
            })

            for (const rating of orderedRatings) {
                // Oy yoksa oluşturur; varsa aynı kaydı günceller.
                await tx.imageRating.upsert({
                    where: {
                        userId_imageId: {
                            userId,
                            imageId: rating.imageId,
                        },
                    },
                    create: {
                        userId,
                        imageId: rating.imageId,
                        score: rating.score,
                    },
                    update: {
                        score: rating.score,
                    },
                })
            }

            if (createdRatings.count > 0 && post.authorId !== userId) {
                const notification: RatingNotification = {
                    id: randomUUID(),
                    type: "rating",
                    targetType: "post",
                    targetId: postId,
                    senderId: userId,
                    receiverId: post.authorId,
                }

                await tx.notificationOutbox.create({
                    data: { id: notification.id, payload: notification },
                })
            }
        })

        const [averages, raterCounts] = await Promise.all([
            prisma.imageRating.groupBy({
                by: ["imageId"],
                where: { imageId: { in: [...imageIds] } },
                _avg: { score: true },
            }),
            getPostRaterCounts([postId]),
        ])
        const averageByImageId = new Map(
            averages.map(rating => [rating.imageId, rating._avg.score])
        )
        const result: PostRatingResult = {
            postId,
            raterCount: raterCounts.get(postId) ?? 0,
            images: ratings.map(rating => ({
                id: rating.imageId,
                averageScore: averageByImageId.get(rating.imageId) ?? null,
                userScore: rating.score,
            })),
        }

        return Response.json(
            { success: true, ...result },
            { status: 200 }
        )
    } catch (error) {
        if (error instanceof RequestError) {
            return Response.json(
                { error: error.message },
                { status: error.status }
            )
        }

        console.error("Failed to submit ratings:", error)

        return Response.json(
            { error: "Failed to submit ratings." },
            { status: 500 }
        )
    }
}
