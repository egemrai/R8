import express from "express"
import { requireGateway } from "./middlewares/requireGateway.js"
import notificationRoutes from "./routes/notificationRoutes.js"

const app = express()

app.use(express.json())

app.use("/api/notifications", requireGateway, notificationRoutes)

app.get("/health", (_req, res) => {
    res.json({ status: "ok" })
})

export default app
