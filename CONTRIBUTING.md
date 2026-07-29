# Contributing

Thank you for contributing to TypeScript Memory.

## Development Setup

1. Install Bun 1.3 or later and Docker with Docker Compose.
2. Install dependencies with `bun install`.
3. Create a local configuration with `install -m 600 .env.example .env`.
4. Add model API keys to `.env`.
5. Start PostgreSQL with `docker compose up -d --wait`.

## Before Submitting

Run the local checks:

```sh
bun run lint
bun test
bun run check
bun run build
docker compose config --quiet
```

Keep changes focused and update the README when behavior or configuration
changes. Never commit `.env`, API keys, database exports, or remembered
content.

## Pull Requests

Describe the behavior being changed, why it is needed, and how it was tested.
Small, independently reviewable pull requests are preferred.
