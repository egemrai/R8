import 'server-only'

import { APIError, betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import prisma from "./prisma"
import { nextCookies } from "better-auth/next-js"
import { username } from "better-auth/plugins"
import { headers } from "next/headers"
import { indexUserJob } from "@/jobs/bullmq/producers/user"

export const auth = betterAuth({
    database: prismaAdapter(prisma, {
        provider: "postgresql",
    }),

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


    emailAndPassword: {
        enabled: true,
        minPasswordLength: 1,
        maxPasswordLength: 32,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, url, token }, request) => {
            // console.log('user:', user)
            // console.log('reset password url:', url)
            // console.log('token:', token)

        },
        onPasswordReset: async ({ user }, request) => {
            // your logic here
            console.log(`Password for user ${user.email ?? 'user.email boş'} has been reset.`);
        },
    },
    plugins: [nextCookies(), username()],
    user: {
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
