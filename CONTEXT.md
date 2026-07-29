# Memory Context

This context defines the language for preserving user-provided information and
retrieving it by relevance.

## Language

**Memory**:
A user-provided piece of information preserved as one retrievable unit.
_Avoid_: Record, note, fact

**Remember**:
The action that preserves user-provided information as a new **Memory**.
_Avoid_: Upsert, deduplicate

**Recall**:
A relevance search that returns **Memories** ranked for a user-provided query.
_Avoid_: Answer, lookup, exact match

**Model Call**:
One logical invocation of a configured model API, including SDK-managed retries.
_Avoid_: LLM call, HTTP attempt

## Relationships

- Each **Remember** action creates exactly one distinct **Memory**, even when
  its content matches an existing **Memory**
- **Remember** succeeds only when the new **Memory** can participate fully in
  **Recall**

## Example Dialogue

> **User:** "Remember that TypeScript 7 uses Go for a faster compiler."
> **System:** "A new **Memory** has been created."
> **User:** "**Recall** what changed in the TypeScript compiler."
> **System:** "Here are the most relevant **Memories**, ranked by relevance."
