#!/bin/sh
set -eu

project_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$project_dir"

docker compose -f docker-compose.prod.yml run --rm -T certbot \
    renew \
    --webroot \
    --webroot-path /var/www/certbot \
    --non-interactive \
    --quiet

docker compose -f docker-compose.prod.yml exec -T nginx nginx -t

docker compose -f docker-compose.prod.yml exec -T nginx nginx -s reload