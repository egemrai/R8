export interface CurrentUser {
    id: string
    username: string
    image: string | null
}

export interface PostImageData {
    id: string
    position: number
    secureUrl: string
    width: number
    height: number
    scoreColor: string
    scoreLocation: "topLeft" | "topRight" | "bottomLeft" | "bottomRight"
    averageScore: number | null
    userScore: number | null
}

export interface PostCardData {
    id: string
    authorId: string
    content: string | null
    createdAt: string
    direction: "horizontal" | "vertical"
    raterCount: number
    commentCount: number
    author: {
        username: string
        image: string | null
    }
    mergedImage: {
        secureUrl: string
        width: number
        height: number
    }
    images: PostImageData[]
}

export type FeedType = "following" | "admin"

export interface FeedCursor {
    id: string
    createdAt: string
}

export interface FeedPage {
    posts: PostCardData[]
    nextCursor: FeedCursor | null
    emptyReason: "not-following" | "no-posts" | null
}

export interface PostRatingResult {
    postId: string
    raterCount: number
    images: {
        id: string
        averageScore: number | null
        userScore: number
    }[]
}
