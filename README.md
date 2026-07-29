# TypeScript Memory

A small command-line memory store built with TypeScript and Bun. It uses
OpenRouter-compatible models to generate embeddings and search keywords, then
stores and retrieves memories from PostgreSQL with pgvector.

> [!NOTE]
> This project is an experimental demonstration, not a production-ready memory
> service.

Recall combines vector similarity (75%) with PostgreSQL trigram similarity
(25%) and returns the five best matches.

Recall first retrieves bounded candidate sets: up to 50 Memories from an HNSW
cosine index over the first 2,000 embedding dimensions and up to 50 Memories
from GIN-indexed trigram matches. It then applies the hybrid score using the
full 4,096-dimensional embeddings only to the union of those candidates. This
keeps Recall bounded while preserving exact full-vector reranking.

## Requirements

- [Bun](https://bun.sh/) 1.3 or later
- [Docker](https://docs.docker.com/get-docker/) with Docker Compose
- An API key for the configured embedding and generation providers

The example configuration uses [OpenRouter](https://openrouter.ai/) for both
models.

## Quick Start

1. Install dependencies:

   ```sh
   bun install
   ```

2. Create your local environment file:

   ```sh
   install -m 600 .env.example .env
   ```

   Keep `.env` readable and writable only by its owner because it contains
   model API keys and the database password.

3. Add API keys for the configured model endpoints to `.env`. The same key can
   be used for both when both models use one provider:

   ```dotenv
   EMBEDDINGS_API_KEY=your-api-key
   GENERATION_API_KEY=your-api-key
   ```

4. Build and start PostgreSQL, waiting for it to become healthy:

   ```sh
   docker compose up -d --wait
   ```

   SQL files in `migrations/` run automatically the first time the database
   volume is initialized.

5. Store and recall memories:

   ```sh
   printf '%s\n' "TypeScript 7 uses Go for a faster compiler" | bun run remember
   printf '%s\n' "What changed in the TypeScript compiler?" | bun run recall
   ```

   Stdin avoids placing the Memory or Recall query in shell history and takes
   precedence when command arguments are also supplied. For non-sensitive
   input, the argument form remains available as a convenience:

   ```sh
   bun run recall "What changed in the TypeScript compiler?"
   ```

## Configuration

Configuration is loaded from `.env` by Bun and Docker Compose. The defaults in
`.env.example` are ready for the bundled PostgreSQL service except for the API
key.

| Variable | Purpose |
| --- | --- |
| `POSTGRES_HOST` | Database host used by the CLI |
| `POSTGRES_PORT` | Host port exposed by Docker Compose |
| `POSTGRES_DB` | Database name |
| `POSTGRES_USER` | Database user |
| `POSTGRES_PASSWORD` | Database password |
| `POSTGRES_CONNECTION_TIMEOUT_SECONDS` | Maximum database connection time; defaults to 5 seconds |
| `POSTGRES_STATEMENT_TIMEOUT_MS` | Maximum database statement time; defaults to 10 seconds |
| `POSTGRES_TEMP_FILE_LIMIT_KB` | Per-process PostgreSQL temporary-file limit; defaults to 256 MiB |
| `POSTGRES_MAX_DATABASE_BYTES` | Soft database-size admission limit for Remember; defaults to 5 GiB |
| `POSTGRES_CPUS` | PostgreSQL container CPU limit; defaults to 1 CPU |
| `POSTGRES_MEMORY_LIMIT` | PostgreSQL container memory limit; defaults to 1 GiB |
| `MODEL_TIMEOUT_MS` | Timeout for each Model Call; defaults to 30 seconds |
| `MODEL_MAX_RETRIES` | SDK retries for each Model Call; defaults to 1 |
| `MAX_INPUT_BYTES` | Maximum UTF-8 size of Memory content or Recall queries; defaults to 16 KiB |
| `EMBEDDINGS_API_KEY` | API key sent only to the embeddings endpoint |
| `EMBEDDINGS_BASE_URL` | OpenAI-compatible embeddings endpoint |
| `EMBEDDINGS_MODEL` | Model used to embed memories and queries |
| `EMBEDDING_DIMENSIONS` | Expected embedding size; must remain `4096` for the current schema |
| `GENERATION_API_KEY` | API key sent only to the generation endpoint |
| `GENERATION_BASE_URL` | OpenAI-compatible chat completions endpoint |
| `GENERATION_MODEL` | Model used to extract search keywords; non-reasoning models are recommended |
| `GENERATION_MAX_TOKENS` | Keyword generation token cap; defaults to 128 |

The database image uses PostgreSQL 18.4 and pgvector 0.8.3.

Model base URLs must use HTTPS. Plain HTTP is accepted only for loopback
addresses such as `localhost`, `127.0.0.1`, or `::1`, which allows local model
servers without permitting plaintext remote connections.

Remember checks the current database size before making Model Calls. The 5 GiB
default is a soft admission bound rather than a filesystem quota: an accepted
Memory, indexes, and PostgreSQL maintenance data can take the database slightly
past it. Configure a host-level volume quota when a hard storage ceiling is
required.

Remember runs its embedding and keyword Model Calls concurrently. If either
fails after its configured retries, the shared abort signal cancels the other.
Keyword generation that reaches its token cap fails Remember rather than
storing truncated keywords.

## Commands

| Command | Description |
| --- | --- |
| `printf '%s\n' "text" \| bun run remember` | Generate an embedding and keywords, then store a Memory |
| `printf '%s\n' "query" \| bun run recall` | Return the five highest-scoring Memories |
| `bun run check` | Type-check the project without emitting files |
| `bun run build` | Compile TypeScript into `dist/` |

Both commands also accept input as an argument, such as `bun run remember
"text"`. Arguments may be retained in shell history and exposed through
process inspection, terminal recording, or diagnostic snapshots, especially
while a Model Call is running. Use stdin for sensitive input.

## Model Usage

Remember sends the complete Memory to both configured model endpoints: the
embedding endpoint receives it as embedding input, and the generation endpoint
receives it to extract keywords. Recall sends each query to the embedding
endpoint. Do not Remember sensitive content unless you trust both endpoints and
their providers. A loopback endpoint can be used when data must remain local.

The example OpenRouter configuration reports spend, token usage, and request
counts on the [OpenRouter Activity page](https://openrouter.ai/activity). Usage
can be grouped by API key. When user accounts are added, assigning one
OpenRouter API key to each user will provide per-user reporting and independent
spending controls without a local usage ledger.

## Database Lifecycle

Stop the database without deleting stored memories:

```sh
docker compose down
```

To rerun initialization migrations from an empty database, delete the volume
and start the service again. This permanently removes all stored memories:

```sh
docker compose down -v
docker compose up -d --wait
```

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the local
development workflow and [SECURITY.md](SECURITY.md) for reporting security
issues.

## License

Licensed under the [MIT License](LICENSE).
