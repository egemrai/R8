import { Client } from "@elastic/elasticsearch"

const node =
  process.env.ELASTICSEARCH_URL ?? "http://localhost:9200"

const username = process.env.ELASTICSEARCH_USERNAME
const password = process.env.ELASTICSEARCH_PASSWORD

if (
  process.env.NODE_ENV === "production" &&
  (!username || !password)
) {
  throw new Error("Elasticsearch credentials are required.")
}

export const elasticSearchClient = new Client({
  node,
  auth:
    username && password
      ? { username, password }
      : undefined,
})