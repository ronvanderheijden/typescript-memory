import { SQL } from "bun";
import OpenAI from "openai";

type EmbeddingConfig = {
  client: OpenAI;
  model: string;
  dimensions: number;
};

const MIN_EMBEDDING_NORM = 1e-12;
const DEFAULT_MODEL_TIMEOUT_MS = 30_000;
const DEFAULT_MODEL_MAX_RETRIES = 1;
const DEFAULT_MAX_INPUT_BYTES = 16 * 1024;
const DEFAULT_GENERATION_MAX_TOKENS = 128;
const DEFAULT_DATABASE_CONNECTION_TIMEOUT_SECONDS = 5;
const DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS = 10_000;
const DEFAULT_DATABASE_TEMP_FILE_LIMIT_KB = 256 * 1024;
const DEFAULT_MAX_DATABASE_BYTES = 5 * 1024 * 1024 * 1024;

function required(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function configuredInteger(
  name: string,
  fallback: number,
  minimum = 1,
): number {
  const value = process.env[name]?.trim();

  if (!value) {
    return fallback;
  }

  if (!/^\d+$/.test(value)) {
    throw new Error(
      `${name} must be an integer greater than or equal to ${minimum}`,
    );
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(
      `${name} must be an integer greater than or equal to ${minimum}`,
    );
  }

  return parsed;
}

export function validateModelBaseURL(name: string, value: string): void {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  const loopback =
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(url.hostname);

  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error(
      `${name} must use HTTPS unless it targets a loopback address`,
    );
  }
}

function modelBaseURL(name: string): string {
  const value = required(name);
  validateModelBaseURL(name, value);
  return value;
}

function modelClient(apiKeyName: string, baseURLName: string): OpenAI {
  return new OpenAI({
    apiKey: required(apiKeyName),
    baseURL: modelBaseURL(baseURLName),
    timeout: configuredInteger("MODEL_TIMEOUT_MS", DEFAULT_MODEL_TIMEOUT_MS),
    maxRetries: configuredInteger(
      "MODEL_MAX_RETRIES",
      DEFAULT_MODEL_MAX_RETRIES,
      0,
    ),
  });
}

function modelCallSignal(signal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(
    configuredInteger("MODEL_TIMEOUT_MS", DEFAULT_MODEL_TIMEOUT_MS),
  );

  return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

function embeddingConfig(): EmbeddingConfig {
  const dimensions = Number.parseInt(required("EMBEDDING_DIMENSIONS"), 10);

  if (!Number.isInteger(dimensions) || dimensions < 1) {
    throw new Error("EMBEDDING_DIMENSIONS must be a positive integer");
  }

  return {
    client: modelClient("EMBEDDINGS_API_KEY", "EMBEDDINGS_BASE_URL"),
    model: required("EMBEDDINGS_MODEL"),
    dimensions,
  };
}

export function database(): SQL {
  const port = Number.parseInt(required("POSTGRES_PORT"), 10);

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("POSTGRES_PORT must be a valid port number");
  }

  return new SQL({
    adapter: "postgres",
    hostname: required("POSTGRES_HOST"),
    port,
    database: required("POSTGRES_DB"),
    username: required("POSTGRES_USER"),
    password: required("POSTGRES_PASSWORD"),
    max: 1,
    connectionTimeout: configuredInteger(
      "POSTGRES_CONNECTION_TIMEOUT_SECONDS",
      DEFAULT_DATABASE_CONNECTION_TIMEOUT_SECONDS,
    ),
    connection: {
      statement_timeout: configuredInteger(
        "POSTGRES_STATEMENT_TIMEOUT_MS",
        DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS,
      ),
      temp_file_limit: configuredInteger(
        "POSTGRES_TEMP_FILE_LIMIT_KB",
        DEFAULT_DATABASE_TEMP_FILE_LIMIT_KB,
      ),
    },
  });
}

export async function createEmbedding(
  input: string,
  signal?: AbortSignal,
): Promise<number[]> {
  const { client, model, dimensions } = embeddingConfig();
  const response = await client.embeddings.create(
    { model, input },
    { signal: modelCallSignal(signal) },
  );
  const embedding = response.data[0]?.embedding;

  if (!embedding) {
    throw new Error("The embedding API returned no embedding");
  }

  validateEmbedding(embedding, dimensions);

  return embedding;
}

export function validateEmbedding(
  embedding: number[],
  dimensions: number,
): void {
  if (embedding.length !== dimensions) {
    throw new Error(
      `The embedding API returned ${embedding.length} dimensions; expected ${dimensions}`,
    );
  }

  if (embedding.some((component) => !Number.isFinite(component))) {
    throw new Error("The embedding API returned a non-finite component");
  }

  if (Math.hypot(...embedding) <= MIN_EMBEDDING_NORM) {
    throw new Error("The embedding API returned a zero or near-zero vector");
  }
}

export async function createKeywords(
  input: string,
  signal?: AbortSignal,
): Promise<string> {
  const client = modelClient("GENERATION_API_KEY", "GENERATION_BASE_URL");
  const response = await client.chat.completions.create(
    {
      model: required("GENERATION_MODEL"),
      temperature: 0,
      max_completion_tokens: configuredInteger(
        "GENERATION_MAX_TOKENS",
        DEFAULT_GENERATION_MAX_TOKENS,
      ),
      messages: [
        {
          role: "system",
          content:
            "Extract concise search keywords and key phrases from the user's memory. Return only a comma-separated list with no commentary.",
        },
        { role: "user", content: input },
      ],
    },
    { signal: modelCallSignal(signal) },
  );
  const choice = response.choices[0];

  if (choice?.finish_reason === "length") {
    throw new Error("The generation API reached the keyword token limit");
  }

  const keywords = choice?.message.content?.trim();

  if (!keywords) {
    throw new Error("The generation API returned no keywords");
  }

  return keywords;
}

export function vectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}

export function validateInputSize(input: string, maxBytes: number): void {
  const bytes = new TextEncoder().encode(input).byteLength;

  if (bytes > maxBytes) {
    throw new Error(`Input exceeds the configured ${maxBytes}-byte limit`);
  }
}

export function validateDatabaseCapacity(
  sizeBytes: bigint,
  maxBytes: bigint,
): void {
  if (sizeBytes >= maxBytes) {
    throw new Error(
      `Database size ${sizeBytes} bytes has reached the configured ${maxBytes}-byte limit`,
    );
  }
}

export async function ensureDatabaseCapacity(sql: SQL): Promise<void> {
  const [databaseSize] = await sql<{ size_bytes: string }[]>`
    SELECT pg_database_size(current_database())::text AS size_bytes
  `;

  if (!databaseSize) {
    throw new Error("The database did not return its current size");
  }

  validateDatabaseCapacity(
    BigInt(databaseSize.size_bytes),
    BigInt(
      configuredInteger(
        "POSTGRES_MAX_DATABASE_BYTES",
        DEFAULT_MAX_DATABASE_BYTES,
      ),
    ),
  );
}

type TextInput = {
  text(): Promise<string>;
};

export async function commandInput(
  command: string,
  args = process.argv.slice(2),
  stdin: TextInput | undefined = process.stdin.isTTY ? undefined : Bun.stdin,
): Promise<string> {
  const stdinInput = (await stdin?.text())?.trim();
  const input = stdinInput || args.join(" ").trim();

  if (!input) {
    throw new Error(
      `Usage: printf '%s\\n' "text" | bun run ${command}\n` +
        `   or: bun run ${command} "text"`,
    );
  }

  validateInputSize(
    input,
    configuredInteger("MAX_INPUT_BYTES", DEFAULT_MAX_INPUT_BYTES),
  );

  return input;
}

export function reportError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
}
