import 'server-only'

import { APIError, betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import prisma from "./prisma"
import { nextCookies } from "better-auth/next-js"
import { username } from "better-auth/plugins"
import { headers } from "next/headers"
import { indexUserJob } from "@/jobs/bullmq/producers/user"
import { sendEmail } from "@/lib/email/send-email"
import { createAuthMiddleware, getIp } from "better-auth/api"
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit"

export const auth = betterAuth({
    database: prismaAdapter(prisma, {
        provider: "postgresql",
    }),
    // databaseHooks → Veritabanındaki kayıt işlemleri sırasında.
    databaseHooks: {
        user: {
            create: {
                before: async (user, ctx) => {
                    const username = (user as any).username?.trim()

                    if (!username) {
                        throw new APIError("BAD_REQUEST", {
                            message: "Username is required",
                        });
                    }

                    const normalized = username.toLowerCase()

                    if (!/^[a-z](?:[a-z0-9]|[_.](?![_.])){0,31}$/.test(normalized)) {
                        throw new APIError("BAD_REQUEST", {
                            message: "Username must start with a letter and contain only letters, numbers, underscore",
                        });
                    }

                    return {
                        data: {
                            ...user,
                            username: normalized,
                        },
                    };
                },
                after: async (user: any, ctx) => {
                    await indexUserJob(user.id)
                }
            },
        },
        session: {
            create: {
                before: async (session, ctx) => {

                    //Hook içinde getSession() tehlikeli olabilirmiş, o yüzden kullanamıyorum
                    // const session_ = await auth.api.getSession({
                    //     headers: await headers(),
                    // })
                    // if (session_) {
                    //     throw new Error('session already exist')
                    // }
                    // console.log('şu anlık session_:', session_)

                    // // console.log('şu an giriş yapılacak olan session ön bilgileri:', session)

                    const MAX_SESSIONS = 4

                    if (!session.userId) {
                        throw new Error('databaseHook session create before -> session.userId missing')
                    }

                    if (!ctx) {
                        throw new Error("Session context is missing.")
                    }

                    // Yalnızca süresi dolmamış oturumları sayar.
                    const activeSessionCount = await ctx.context.adapter.count({
                        model: "session",
                        where: [
                            { field: "userId", value: session.userId },
                            { field: "expiresAt", operator: "gt", value: new Date() },
                        ],
                    })

                    if (activeSessionCount >= MAX_SESSIONS) {
                        throw new APIError("BAD_REQUEST", {
                            message: "Session limit reached",
                        })
                    }

                    return {
                        data: session,
                    }
                },
            },
        },
    },
    // hooks → Auth endpoint’i çalışırken.
    hooks: {
        before: createAuthMiddleware(async (ctx) => {
            const isResetRequest = ctx.path === "/request-password-reset"
            const isResetSubmit = ctx.path === "/reset-password"

            if (!isResetRequest && !isResetSubmit) return

            const ip = getIp(
                ctx.headers ?? new Headers(),
                ctx.context.options
            )

            if (!ip) {
                throw new APIError("SERVICE_UNAVAILABLE", {
                    message: "Unable to process this request.",
                })
            }

            // Mail isteme: IP başına 15 dakikada 5 istek.
            // Şifre değiştirme: IP başına 15 dakikada 10 deneme.
            await enforceAuthRateLimit(
                `${ctx.path}:ip:${ip}`,
                isResetRequest ? 5 : 10,
                15 * 60
            )

            if (isResetRequest) {
                const email = ctx.body?.email

                if (typeof email !== "string") return

                // Aynı email için iki gönderim arasında 60 saniye bekletir.
                await enforceAuthRateLimit(
                    `password-reset:email-cooldown:${email.trim().toLowerCase()}`,
                    1,
                    60
                )

                // Farklı IP'lerden aynı adrese gönderimleri de sınırlar.
                await enforceAuthRateLimit(
                    `password-reset:email:${email.trim().toLowerCase()}`,
                    3,
                    60 * 60
                )
            }
        }),
    },

    advanced: {
        ipAddress: {
            ipAddressHeaders:
                process.env.NODE_ENV === "production"
                    ? ["x-real-ip"]
                    : [],
        },
    },

    emailAndPassword: {
        enabled: true,
        minPasswordLength: 1,
        maxPasswordLength: 32,
        revokeSessionsOnPasswordReset: true,
        requireEmailVerification: false,
        resetPasswordTokenExpiresIn: 60 * 60,

        sendResetPassword: async ({ user, url }) => {
            await sendEmail({
                to: user.email,
                subject: "Reset your password",
                text: [
                    "You requested to reset your RateEight password.",
                    "",
                    "Choose a new password using the link below:",
                    url,
                    "",
                    "This link expires in 1 hour.",
                    "If you did not request this reset, ignore this email.",
                ].join("\n"),
            })

        },
        onPasswordReset: async ({ user }, request) => {
            // your logic here
            // ilerde lazım olursa kullan, şifre değiştikten sonra çalışıyo
        },
    },
    emailVerification: {
        sendOnSignUp: false,
        sendOnSignIn: false,
        autoSignInAfterVerification: false,
        expiresIn: 60 * 60,

        sendVerificationEmail: async ({ user, url }) => {
            const verificationUrl = new URL(url)

            // Yeni adres doğrulandıktan sonra tamamlandı mesajına döner.
            if (
                verificationUrl.searchParams.get("callbackURL") ===
                "/account/user-info?emailChange=verify-new-email"
            ) {
                verificationUrl.searchParams.set(
                    "callbackURL",
                    "/account/user-info?emailChange=complete"
                )
            }

            await sendEmail({
                to: user.email,
                subject: "Verify your email address",
                text: [
                    "Verify your Rate8 email address using this link:",
                    verificationUrl.toString(),
                    "",
                    "This link expires in 1 hour.",
                    "If you did not request this email, you can ignore it.",
                ].join("\n"),
            })
        },
    },
    plugins: [nextCookies(), username()],
    user: {
        changeEmail: {
            enabled: true,
            updateEmailWithoutVerification: false,

            sendChangeEmailConfirmation: async ({
                user,
                newEmail,
                url,
            }) => {
                await sendEmail({
                    to: user.email,
                    subject: "Confirm your email address change",
                    text: [
                        "You requested to change your RateEight email address.",
                        "",
                        `New email address: ${newEmail}`,
                        "",
                        "Approve this request using the link below:",
                        url,
                        "",
                        "After approval, a verification link will be sent to your new email address.",
                        "This approval link expires in 1 hour.",
                        "If you did not request this change, ignore this email.",
                    ].join("\n"),
                })
            },
        },
        additionalFields: {
            username: {
                type: "string",
                required: true,
                unique: true,

            },
            role: {
                type: "string",
                defaultValue: "user",
            },
        },
    },
    rateLimit: {
        enabled: true,
        //...other options
    },
    session: {
        cookieCache: {
            enabled: true,
            maxAge: 1 * 4 // Cache duration in seconds (5 minutes)
        }
    }
})

// type Session = typeof auth.$Infer.Session
export type Session = typeof auth.$Infer.Session
