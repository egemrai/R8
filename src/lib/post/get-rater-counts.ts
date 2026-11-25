import "server-only"

import prisma from "@/lib/prisma"
import { Prisma } from "@/generated/prisma/client"

export async function getPostRaterCounts(
    postIds: string[]
): Promise<Map<string, number>> {
    if (postIds.length === 0) return new Map()

    const rows = await prisma.$queryRaw<
        { postId: string; count: bigint }[]
    >(Prisma.sql`
        SELECT
            image."postId",
            COUNT(DISTINCT rating."userId") AS "count"
        FROM "ImageRating" AS rating
        INNER JOIN "PostImage" AS image
            ON image."id" = rating."imageId"
        WHERE image."postId" IN (${Prisma.join(postIds)})
        GROUP BY image."postId"
    `)

    return new Map(
        rows.map(row => [row.postId, Number(row.count)])
    )
}
