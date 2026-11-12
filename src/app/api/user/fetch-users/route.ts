import prisma from "@/lib/prisma"


export async function POST(req: Request) {
    try {

        const data = await req.json()
        const { searchInput, cursor } = data

        if (typeof searchInput !== "string" || !searchInput.trim()) {
            return Response.json(
                { error: "Search input must be a non-empty string." },
                { status: 400 }
            )
        }

        if (cursor != null && (typeof cursor !== "string" || !cursor.trim())) {
            return Response.json(
                { error: "Invalid cursor." },
                { status: 400 }
            )
        }

        // db'deki  username tipine göre hazırlandı
        const query = searchInput.trim().toLowerCase()
        if (!/^[a-z](?:[a-z0-9]|[_.](?![_.])){0,31}$/.test(query)) {
            return Response.json({
                users: [],
                cursor: null,
                hasMore: false,
            })
        }
        const escapedQuery = query.replace(/[\\%_]/g, "\\$&")
        // dönen kullanıcı sayısı
        const take = 6


        const users = await prisma.user.findMany({
            where: {
                username: {
                    startsWith: escapedQuery,
                    mode: "insensitive",
                },
            },
            select: {
                id: true,
                username: true,
                image: true,
            },
            orderBy: { id: "asc" },
            take: take + 1,
            ...(cursor
                ? {
                    cursor: { id: cursor },
                    skip: 1,
                }
                : {}),
        })

        //editedUsers prismadan gelen user sayısı take+1 old için -> take +1 sayıda eleman dönerse -> sonuncuyu response'a dahil etmiyoruz. (hepsi hasMore hesaplayabilmek için)
        const editedUsers = users.slice(0, take)
        const hasMore = users.length > take
        const nextCursor = hasMore ? editedUsers.at(-1)?.id ?? null : null


        return Response.json({
            users: editedUsers,
            cursor: nextCursor,
            hasMore,
        })
    } catch (error) {
        console.error("Failed to fetch users:", error)
        return Response.json(
            { error: "Failed to load users." },
            { status: 500 })
    }


}