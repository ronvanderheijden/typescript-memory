import {
  commandInput,
  createEmbedding,
  createKeywords,
  database,
  ensureDatabaseCapacity,
  reportError,
  vectorLiteral,
} from "./memory.js";

type InsertedMemory = {
  id: string;
  created_at: Date;
};

async function remember(): Promise<void> {
  const content = await commandInput("remember");
  const sql = database();

  try {
    await ensureDatabaseCapacity(sql);

    const controller = new AbortController();
    const abortOnFailure = async <T>(
      operation: (signal: AbortSignal) => Promise<T>,
    ): Promise<T> => {
      try {
        return await operation(controller.signal);
      } catch (error) {
        controller.abort();
        throw error;
      }
    };
    const [embedding, keywords] = await Promise.all([
      abortOnFailure((signal) => createEmbedding(content, signal)),
      abortOnFailure((signal) => createKeywords(content, signal)),
    ]);

    const [memory] = await sql<InsertedMemory[]>`
      INSERT INTO memories (content, keywords, embedding)
      VALUES (${content}, ${keywords}, ${vectorLiteral(embedding)}::vector)
      RETURNING id, created_at
    `;

    if (!memory) {
      throw new Error("The database did not return the stored memory");
    }

    console.log(`Remembered ${memory.id} at ${memory.created_at.toISOString()}`);
    console.log(`Keywords: ${keywords}`);
  } finally {
    await sql.close();
  }
}

remember().catch(reportError);
