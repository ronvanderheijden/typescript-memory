import { describe, expect, test } from "bun:test";

import {
  commandInput,
  validateDatabaseCapacity,
  validateEmbedding,
  validateInputSize,
  validateModelBaseURL,
} from "../src/memory.js";

describe("commandInput", () => {
  test("prefers piped stdin to arguments", async () => {
    const stdin = { text: async () => "sensitive input\n" };

    expect(await commandInput("remember", ["argument input"], stdin)).toBe(
      "sensitive input",
    );
  });

  test("falls back to arguments when stdin is empty", async () => {
    const stdin = { text: async () => "  \n" };

    expect(await commandInput("recall", ["argument", "input"], stdin)).toBe(
      "argument input",
    );
  });

  test("rejects missing input", async () => {
    // oxlint-disable-next-line typescript/await-thenable -- Bun's rejects matcher is asynchronous.
    await expect(commandInput("recall", [], undefined)).rejects.toThrow(
      "Usage: printf",
    );
  });
});

describe("validateInputSize", () => {
  test("measures UTF-8 bytes rather than characters", () => {
    expect(() => validateInputSize("\u00e9", 2)).not.toThrow();
    expect(() => validateInputSize("\u00e9", 1)).toThrow("1-byte limit");
  });
});

describe("validateDatabaseCapacity", () => {
  test("accepts a database below the configured bound", () => {
    expect(() => validateDatabaseCapacity(99n, 100n)).not.toThrow();
  });

  test("rejects a database at or above the configured bound", () => {
    expect(() => validateDatabaseCapacity(100n, 100n)).toThrow(
      "has reached the configured 100-byte limit",
    );
    expect(() => validateDatabaseCapacity(101n, 100n)).toThrow(
      "has reached the configured 100-byte limit",
    );
  });
});

describe("validateEmbedding", () => {
  test("accepts a finite embedding with the expected dimensions", () => {
    expect(() => validateEmbedding([0.6, 0.8], 2)).not.toThrow();
  });

  test("rejects an embedding with the wrong dimensions", () => {
    expect(() => validateEmbedding([1], 2)).toThrow("1 dimensions; expected 2");
  });

  test.each([
    [[0, 0]],
    [[1e-12, 0]],
    [[1e-13, 0]],
  ])("rejects a zero or near-zero embedding: %p", (embedding) => {
    expect(() => validateEmbedding(embedding, 2)).toThrow(
      "zero or near-zero vector",
    );
  });

  test.each([
    [[Number.NaN, 0]],
    [[Number.POSITIVE_INFINITY, 0]],
    [[Number.NEGATIVE_INFINITY, 0]],
  ])("rejects a non-finite embedding: %p", (embedding) => {
    expect(() => validateEmbedding(embedding, 2)).toThrow(
      "non-finite component",
    );
  });
});

describe("validateModelBaseURL", () => {
  test("accepts HTTPS endpoints", () => {
    expect(() =>
      validateModelBaseURL("MODEL_BASE_URL", "https://models.example.com/v1"),
    ).not.toThrow();
  });

  test.each([
    ["http://localhost:11434/v1"],
    ["http://127.0.0.1:11434/v1"],
    ["http://127.0.0.2:11434/v1"],
    ["http://[::1]:11434/v1"],
  ])("accepts a loopback HTTP endpoint: %s", (url) => {
    expect(() => validateModelBaseURL("MODEL_BASE_URL", url)).not.toThrow();
  });

  test.each([
    ["http://models.example.com/v1"],
    ["ftp://localhost/models"],
  ])("rejects an untrusted endpoint: %s", (url) => {
    expect(() => validateModelBaseURL("MODEL_BASE_URL", url)).toThrow(
      "must use HTTPS unless it targets a loopback address",
    );
  });

  test("rejects an invalid URL", () => {
    expect(() => validateModelBaseURL("MODEL_BASE_URL", "not a URL")).toThrow(
      "MODEL_BASE_URL must be a valid URL",
    );
  });
});
