import { randomUUID } from "node:crypto"
import { v2 as cloudinary } from "cloudinary"

cloudinary.config({
    cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
    api_key: process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
})

export { cloudinary }

type ImageCategory = "profile-images" | "post-images"

function getEnvironment() {
    return process.env.NODE_ENV === "production"
        ? "production"
        : "development"
}

export function createCloudinaryPublicId(category: ImageCategory) {
    return `${getEnvironment()}/${category}/${randomUUID()}`
}

export async function deleteEnvironmentImage(publicId: string) {
    const environment = getEnvironment()

    const belongsToEnvironment =
        publicId.startsWith(`${environment}/profile-images/`) ||
        publicId.startsWith(`${environment}/post-images/`)

    // Eski veya başka ortama ait ortak görselleri Cloudinary'de koru.
    if (!belongsToEnvironment) {
        console.info("Cloudinary deletion skipped:", publicId)
        return
    }

    const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: "image",
        invalidate: true,
    })

    if (result.result !== "ok" && result.result !== "not found") {
        throw new Error(`Cloudinary deletion failed: ${result.result}`)
    }
}
