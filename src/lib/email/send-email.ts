import "server-only"

import { APIError } from "better-auth"
import { Resend } from "resend"

type SendEmailParams = {
    to: string
    subject: string
    text: string
}

export async function sendEmail({
    to,
    subject,
    text,
}: SendEmailParams) {
    const apiKey = process.env.RESEND_API_KEY
    const from = process.env.EMAIL_FROM

    if (!apiKey || !from) {
        throw new APIError("SERVICE_UNAVAILABLE", {
            message: "Email delivery is not configured yet.",
        })
    }

    const resend = new Resend(apiKey)

    const { error } = await resend.emails.send({
        from,
        to,
        subject,
        text,
    })

    if (error) {
        throw new APIError("INTERNAL_SERVER_ERROR", {
            message: "Failed to send email. Please try again later.",
        })
    }
}