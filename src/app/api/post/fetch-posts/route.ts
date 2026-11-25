import { auth } from "@/lib/auth"
import prisma from "@/lib/prisma"
import { getPostRaterCounts } from "@/lib/post/get-rater-counts"
import type { Prisma } from "@/generated/prisma/client"
import type { FeedPage, PostCardData } from "@/types/post"
import { z } from "zod"

export const runtime = "nodejs"

const responseHeaders = { "Cache-Control": "private, no-store" }

const fetchPostsSchema = z.object({
    feed: z.enum(["following", "admin"]).optional(),
    cursorId: z.string().trim().min(1).max(128).optional(),
    cursorCreatedAt: z.iso.datetime().optional(),
}).refine(
    data => Boolean(data.cursorId) === Boolean(data.cursorCreatedAt),
    { message: "Cursor ID and date must be provided together." }
)

export async function GET(req: Request) {
    try {
        const searchParams = new URL(req.url).searchParams
        const parsed = fetchPostsSchema.safeParse({
            feed: searchParams.get("feed") ?? undefined,
            cursorId: searchParams.get("cursorId") ?? undefined,
            cursorCreatedAt: searchParams.get("cursorCreatedAt") ?? undefined,
        })

        if (!parsed.success) {
            return Response.json(
                { error: "Invalid feed or cursor." },
                { status: 400, headers: responseHeaders }
            )
        }

        const session = await auth.api.getSession({ headers: req.headers })
        const userId = session?.user.id
        const feed = parsed.data.feed ?? (session ? "following" : "admin")
        let authorFilter: Prisma.UserWhereInput = { role: "admin" }

        if (feed === "following") {
            if (!session) {
                return Response.json(
                    { error: "Sign in to show" },
                    { status: 401, headers: responseHeaders }
                )
            }

            authorFilter = {
                followers: {
                    some: { followerId: session.user.id }, //burdaki some: {} → author.followers içinde followersId'de şu an session.user.id var mı kontrol ediyor. yani current user takip ediyor mu post sahibini
                },
            }
        }

        const { cursorId, cursorCreatedAt } = parsed.data
        const cursor = cursorId && cursorCreatedAt
            ? { id: cursorId, createdAt: new Date(cursorCreatedAt) }
            : null
        const take = 10

        const fetchedPosts = await prisma.post.findMany({
            where: {
                visibility: "public",
                author: authorFilter,
                mergedImage: { isNot: null },
                images: { some: {} }, // burdaki some: {} → post içinde en az bir fotoğraf varsa kabul ediyor
                // Cursor kaydı silinse bile tarih ve ID üzerinden devam eder.
                ...(cursor ? {
                    OR: [
                        { createdAt: { lt: cursor.createdAt } },
                        {
                            createdAt: cursor.createdAt,
                            id: { lt: cursor.id },
                        },
                    ],
                } : {}),
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: take + 1,
            select: {
                id: true,
                authorId: true,
                content: true,
                createdAt: true,
                direction: true,
                _count: {
                    select: { comments: true },
                },
                author: {
                    select: { username: true, image: true },
                },
                mergedImage: {
                    select: { secureUrl: true, width: true, height: true },
                },
                images: {
                    orderBy: { position: "asc" },
                    select: {
                        id: true,
                        position: true,
                        secureUrl: true,
                        width: true,
                        height: true,
                        scoreColor: true,
                        scoreLocation: true,
                    },
                },
            },
        })

        if (fetchedPosts.length === 0) {
            // Boş akışta, takip yok ile gönderi yok durumlarını ayırır.
            const following = feed === "following" && userId
                ? await prisma.follow.findFirst({
                    where: { followerId: userId },
                    select: { id: true },
                })
                : null

            const response: FeedPage = {
                posts: [],
                nextCursor: null,
                emptyReason: feed === "following" && !following
                    ? "not-following"
                    : "no-posts",
            }

            return Response.json(response, { headers: responseHeaders })
        }

        const posts = fetchedPosts.slice(0, take)
        // [["foto1", "foto2"], ["foto3", "foto4"]] -> flat -> ["foto1", "foto2", "foto3", "foto4"]
        const imageIds = posts.flatMap(post => post.images.map(image => image.id))

        // Puan bilgileri her gönderi için ayrı sorgu yerine topluca alınır.
        const [averages, userRatings, raterCounts] = await Promise.all([
            prisma.imageRating.groupBy({
                by: ["imageId"],
                where: { imageId: { in: imageIds } },
                _avg: { score: true },
            }),
            userId
                ? prisma.imageRating.findMany({
                    where: { userId, imageId: { in: imageIds } },
                    select: { imageId: true, score: true },
                })
                : Promise.resolve([]),
            getPostRaterCounts(posts.map(post => post.id)),
        ])

        const averageByImageId = new Map(
            averages.map(rating => [rating.imageId, rating._avg.score])
        )
        const scoreByImageId = new Map(
            userRatings.map(rating => [rating.imageId, rating.score])
        )

        const response: FeedPage = {
            posts: posts.map((post): PostCardData => {
                if (!post.mergedImage) {
                    throw new Error("Post merged image is missing.")
                }

                const { _count, ...postData } = post

                return {
                    ...postData,
                    createdAt: post.createdAt.toISOString(),
                    mergedImage: post.mergedImage,
                    raterCount: raterCounts.get(post.id) ?? 0,
                    commentCount: _count.comments,
                    images: post.images.map(image => ({
                        ...image,
                        averageScore: averageByImageId.get(image.id) ?? null,
                        userScore: scoreByImageId.get(image.id) ?? null,
                    })),
                }
            }),
            nextCursor: fetchedPosts.length > take
                ? {
                    id: posts[posts.length - 1].id,
                    createdAt: posts[posts.length - 1].createdAt.toISOString(),
                }
                : null,
            emptyReason: null,
        }

        return Response.json(response, { headers: responseHeaders })
    } catch (error) {
        console.error("Failed to fetch posts:", error)

        return Response.json(
            { error: "Failed to load posts." },
            { status: 500, headers: responseHeaders }
        )
    }
}
