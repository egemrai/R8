import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { deleteEnvironmentImage } from "@/lib/cloudinary-assets"
import prisma from "@/lib/prisma"
import { deleteUserImageFromDB } from "@/jobs/bullmq/producers/user"

export async function POST(req: Request) {

    const session = await auth.api.getSession({
        headers: await headers(),
    })

    if (!session) {
        return Response.json(
            { error: "Unauthorized" },
            { status: 401 }
        )
    }

    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { image: true },
    })

    if (!user) {
        return Response.json(
            { error: "User not found" },
            { status: 404 }
        )
    }

    if (!user.image) {
        return Response.json({ error: null },
            { status: 200 })
    }

    try {
        await deleteEnvironmentImage(user.image)
    } catch (error) {
        console.error("Cloudinary delete error:", error)

        return Response.json(
            { error: "Failed to delete image" },
            { status: 502 }
        )
    }

    try {
        await prisma.user.updateMany({
            where: {
                id: session.user.id,
                image: user.image,
            },
            data: {
                image: null,
            },
        })
    } catch (error) {

        try {
            await deleteUserImageFromDB({ userId: session.user.id, publicId: user.image })

            return Response.json(
                { error: null },
                { status: 202 }
            )
        } catch (error) {
            return Response.json(
                { error: "Failed to deleteUserImageFromDB" },
                { status: 500 }
            )
        }
    }


    return Response.json({ error: null },
        { status: 200 })
}
