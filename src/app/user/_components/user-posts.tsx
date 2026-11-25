"use client"

import Link from "next/link"
import { CldImage } from "next-cloudinary"

interface UserPostsProps {
    posts: {
        id: string
        mergedImage: {
            publicId: string
        } | null
    }[]
}

export function UserPosts({ posts }: UserPostsProps) {
    return (
        <section className="h-4/5 w-full overflow-y-auto overscroll-contain">
            {posts.length === 0 ? (
                <p className="py-8 text-center text-sm text-zinc-500">
                    No posts yet.
                </p>
            ) : (
                <div className="grid grid-cols-4 gap-3">
                    {posts.map(post => {
                        if (!post.mergedImage) return null

                        return (
                            <Link
                                key={post.id}
                                href={`/post?postId=${encodeURIComponent(post.id)}`}
                                aria-label="Open post"
                                className="relative block aspect-square overflow-hidden rounded-lg bg-zinc-100 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-blue-500"
                            >
                                <CldImage
                                    src={post.mergedImage.publicId}
                                    width={400}
                                    height={400}
                                    crop="fill"
                                    alt="Post preview"
                                    className="h-full w-full object-cover"
                                />
                            </Link>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
