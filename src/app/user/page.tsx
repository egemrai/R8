
import { Container } from "@/_components/egem-ui/Container"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import prisma from "@/lib/prisma"
import { ProfileClient } from "./_components/profile-Client"
import { UserPosts } from "./_components/user-posts"

export default async function UserProfilePage({
    searchParams,
}: {
    searchParams: Promise<{ username?: string }>
}) {


    const session = await auth.api.getSession({
        headers: await headers(),
    })

    // const searchParams = useSearchParams()
    // const username = searchParams.get("username")
    const username = (await searchParams).username

    let user: any = null
    let count = 0
    let isFollowing = false

    const safeSession = session
        ? JSON.parse(JSON.stringify(session))
        : null

    const isFollowingCheck = () => {
        for (const item of user.followers) {
            if (item.followerId === session?.user.id) {
                count++
                if (count === 1) break
            }
        }
        if (count === 1) {
            return true
        } else {
            return false
        }
    }

    try {

        if (!username) throw Error('username missing')

        user = await prisma.user.findUnique({
            where: {
                username: username,
            }, include: {
                followers: true,
                following: true,
                posts: {
                    where: {
                        // Görseli olan gönderileri getir.
                        mergedImage: {
                            isNot: null,
                        },
                        // Gizli gönderileri yalnızca sahibi görebilir.
                        OR: [
                            { visibility: "public" },
                            ...(session ? [{ authorId: session.user.id }] : []),
                        ],
                    },
                    orderBy: [
                        { createdAt: "desc" },
                        { id: "desc" },
                    ],
                    select: {
                        id: true,
                        mergedImage: {
                            select: {
                                publicId: true,
                            },
                        },
                    },
                },
            },
        })
        // console.log('jsonRes:', user)


        if (!user) throw Error('user missing')

        isFollowing = isFollowingCheck()

    } catch (error) {
        console.error(error)
    }


    return (
        <Container>
            <main className="flex h-[calc(100dvh-65px)] min-h-0 w-full flex-col gap-4 py-4">
                {user ? (
                    <>
                        {/* Profil alanı kendi içeriği kadar yükseklik kaplar. */}
                        <div className="shrink-0">
                            <ProfileClient
                                key={user.id}
                                user={user}
                                username={username!}
                                session={session}
                                initialIsFollowing={isFollowing}
                            />
                        </div>

                        {/* Profilin altında kalan alanı doldurur. */}
                        <div className="min-h-0 flex-1">
                            <UserPosts posts={user.posts} />
                        </div>
                    </>
                ) : (
                    <h1>User Not found</h1>
                )}
            </main>
        </Container>

    )
}

