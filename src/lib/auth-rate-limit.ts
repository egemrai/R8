import "server-only"

import { createHash } from "node:crypto"
import { APIError } from "better-auth"
import { redis } from "@/lib/redis"

const consumeLimitScript = `
    local count = redis.call("INCR", KEYS[1])

    if count == 1 then
        redis.call("EXPIRE", KEYS[1], ARGV[1])
    end

    return {count, redis.call("TTL", KEYS[1])}
`

export async function enforceAuthRateLimit(
    identifier: string,
    max: number,
    windowSeconds: number
) {
    const hash = createHash("sha256")
        .update(identifier)
        .digest("hex")

    let result: [number, number]

    try {
        result = await redis.eval(
            consumeLimitScript,
            1,
            `auth-rate-limit:${hash}`,
            windowSeconds
        ) as [number, number]
    } catch {
        throw new APIError("SERVICE_UNAVAILABLE", {
            message: "Please try again later.",
        })
    }

    const [count, ttl] = result

    if (count > max) {
        const retryAfter = Math.max(1, ttl)

        throw new APIError(
            "TOO_MANY_REQUESTS",
            {
                message:
                    `Too many attempts. Please try again in ${retryAfter} seconds.`,
            },
            {
                "Retry-After": String(retryAfter),
            }
        )
    }
}