import {
  commandInput,
  createEmbedding,
  database,
  reportError,
  vectorLiteral,
} from "./memory.js";

type MemoryMatch = {
  id: string;
  content: string;
  keywords: string;
  created_at: Date;
  score: number;
};

async function recall(): Promise<void> {
  const query = await commandInput("recall");
  const embedding = await createEmbedding(query);
  const sql = database();

  try {
    const memories = await sql.begin(async (transaction) => {
      await transaction`SET LOCAL hnsw.ef_search = 100`;

      return transaction<MemoryMatch[]>`
        WITH vector_candidates AS MATERIALIZED (
          SELECT id
          FROM memories
          ORDER BY
            subvector(embedding, 1, 2000)::vector(2000)
            <=> subvector(${vectorLiteral(embedding)}::vector, 1, 2000)::vector(2000)
          LIMIT 50
        ),
        lexical_candidates AS MATERIALIZED (
          SELECT id
          FROM memories
          WHERE content % ${query} OR keywords % ${query}
          ORDER BY GREATEST(similarity(content, ${query}), similarity(keywords, ${query})) DESC
          LIMIT 50
        ),
        candidate_ids AS (
          SELECT id FROM vector_candidates
          UNION
          SELECT id FROM lexical_candidates
        )
        SELECT
          memories.id,
          memories.content,
          memories.keywords,
          memories.created_at,
          (
            0.75 * GREATEST(0, 1 - (embedding <=> ${vectorLiteral(embedding)}::vector))
            + 0.25 * GREATEST(
              similarity(content, ${query}),
              similarity(keywords, ${query})
            )
          )::double precision AS score
        FROM memories
        INNER JOIN candidate_ids USING (id)
        ORDER BY score DESC, created_at DESC
        LIMIT 5
      `;
    });

    if (memories.length === 0) {
      console.log("No memories found.");
      return;
    }

    for (const [index, memory] of memories.entries()) {
      console.log(`${index + 1}. ${memory.content}`);
      console.log(`   Score: ${memory.score.toFixed(4)}`);
      console.log(`   Keywords: ${memory.keywords || "(none)"}`);
      console.log(`   Created: ${memory.created_at.toISOString()}`);
      console.log(`   ID: ${memory.id}`);
    }
  } finally {
    await sql.close();
  }
}

recall().catch(reportError);
