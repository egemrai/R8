type NotificationBase = {
    id: string
    targetId: string
    senderId: string | null
    receiverId: string
}

export type CommentCreatedNotification = NotificationBase & {
    type: "comment_created"
    targetType: "post" | "comment"
}

export type ReplyCreatedNotification = NotificationBase & {
    type: "reply_created"
    targetType: "comment"
}

export type RatingNotification = NotificationBase & {
    type: "rating"
    targetType: "post"
}

export type NotificationMessage =
    | CommentCreatedNotification
    | ReplyCreatedNotification
    | RatingNotification

export type NotificationItem = {
    id: string
    type:
        | "comment_created"
        | "comment_liked"
        | "comment_disliked"
        | "reply_created"
        | "reply_liked"
        | "reply_disliked"
        | "rating"
    targetType: "post" | "comment" | "conversation"
    targetId: string
    senderId: string | null
    readAt: string | null
    createdAt: string
    senderUsername: string | null
    postId: string | null
}

export type NotificationCursor = {
    id: string
    createdAt: string
}

export type NotificationsResponse = {
    notifications: NotificationItem[]
    hasMore: boolean
    nextCursor: NotificationCursor | null
}
