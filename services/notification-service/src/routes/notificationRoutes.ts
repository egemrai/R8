import { Router } from "express"
import {
    fetchNotifications,
    fetchUnreadNotificationCount,
    markAllNotificationsAsRead,
    markNotificationAsRead,
} from "../controllers/notificationController.js"

const notificationRoutes = Router()

notificationRoutes.get("/", fetchNotifications)
notificationRoutes.get("/unread-count", fetchUnreadNotificationCount)
notificationRoutes.patch("/read-all", markAllNotificationsAsRead)
notificationRoutes.patch("/:id/read", markNotificationAsRead)

export default notificationRoutes
