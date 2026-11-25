import { z } from "zod"
import {
    NotificationType,
    NotificationTargetType,
} from "../generated/prisma/enums.js"

export const notificationMessageSchema = z.strictObject({
    id: z.uuid(),
    type: z.enum(NotificationType),
    targetType: z.enum(NotificationTargetType),
    targetId: z.string().min(1).max(128),
    senderId: z.string().min(1).max(128).nullable(),
    receiverId: z.string().min(1).max(128),
})

// notificationMessageExample
// {
//   "id": "0f8fad5b-d9cb-469f-a165-70867728950e",
//   "type": "comment_created",
//   "targetType": "post",
//   "targetId": "post-id",
//   "senderId": "sender-user-id",
//   "receiverId": "receiver-user-id"
// }