function requiredEnv(name) {
    const value = process.env[name]

    if (!value) {
        throw new Error(`${name} is required.`)
    }

    return value
}

const baseUrl = requiredEnv("ELASTICSEARCH_URL")
const adminPassword = requiredEnv("ELASTIC_PASSWORD")
const username = requiredEnv("ELASTICSEARCH_USERNAME")
const password = requiredEnv("ELASTICSEARCH_PASSWORD")

if (username === "elastic" || password === adminPassword) {
    throw new Error("Use separate Elasticsearch application credentials.")
}

const authorization =
    `Basic ${Buffer.from(`elastic:${adminPassword}`).toString("base64")}`

async function request(method, path, body, allowNotFound = false) {
    const response = await fetch(new URL(path, baseUrl), {
        method,
        headers: {
            Authorization: authorization,
            "Content-Type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
    })

    await response.arrayBuffer()

    if (
        !response.ok &&
        !(allowNotFound && response.status === 404)
    ) {
        throw new Error(
            `Elasticsearch ${method} ${path} failed: HTTP ${response.status}`
        )
    }

    return response.status
}

// Uygulama yalnızca bu iki index üzerinde işlem yapabilir.
await request("PUT", "/_security/role/rateeight_app", {
    cluster: [],
    indices: [
        {
            names: ["users", "follows"],
            privileges: [
                "read",
                "write",
                "create_index",
                "view_index_metadata",
                "auto_configure",
            ],
        },
    ],
})

await request(
    "PUT",
    `/_security/user/${encodeURIComponent(username)}`,
    {
        password,
        roles: ["rateeight_app"],
        enabled: true,
    }
)

const keyword = { type: "keyword" }

const text = {
    type: "text",
    analyzer: "standard",
    fields: { keyword },
}

// Mevcut uygulamadaki mapping'lerle aynı alanlar.
const indexes = {
    users: {
        username: text,
        image: keyword,
        followersCount: { type: "integer" },
        followingCount: { type: "integer" },
        postsCount: { type: "integer" },
        emailVerified: { type: "boolean" },
        role: keyword,
        createdAt: { type: "date" },
    },

    follows: {
        followerId: keyword,
        followingId: keyword,
        followerUsername: text,
        followingUsername: text,
        followerImage: keyword,
        followingImage: keyword,
        createdAt: { type: "date" },
    },
}

for (const [index, properties] of Object.entries(indexes)) {
    const status = await request("HEAD", `/${index}`, undefined, true)

    if (status === 404) {
        await request("PUT", `/${index}`, {
            settings: {
                number_of_shards: 1,
                number_of_replicas: 0,
            },
            mappings: { properties },
        })

        console.log(`Index created: ${index}`)
    } else {
        console.log(`Index already exists: ${index}`)
    }
}

console.log("Elasticsearch application setup completed.")