import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { Container } from "@/_components/egem-ui/Container"
import { NotificationList } from "@/_components/egem-ui/NotificationList"

export default async function NotificationsPage({
    searchParams,
}: {
    searchParams: Promise<{ page?: string | string[] }>
}) {
    const session = await auth.api.getSession({
        headers: await headers(),
    })

    if (!session) redirect("/sign-in")

    const { page: requestedPage } = await searchParams
    const page = requestedPage === undefined ? 1 : Number(requestedPage)

    if (
        (requestedPage !== undefined && typeof requestedPage !== "string") ||
        !Number.isSafeInteger(page) ||
        page < 1 ||
        page > 1_000_000
    ) {
        redirect("/notifications")
    }

    return (
        <Container>
            <main className="w-full py-6">
                <h1 className="mb-5 text-xl font-semibold">
                    All notifications
                </h1>

                <div className="overflow-hidden rounded-xl border border-border">
                    <NotificationList
                        key={`${session.user.id}:${page}`}
                        view="all"
                        page={page}
                    />
                </div>
            </main>
        </Container>
    )
}
