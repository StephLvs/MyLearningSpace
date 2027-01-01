import type { APIRoute } from "astro";
import db from "../../lib/documents-db";

export const prerender = false;

const fail = (message: string, status = 400) =>
  Response.json({ error: message }, { status });

const validCategory = (value: unknown): value is string =>
  typeof value === "string" &&
  Boolean(
    db.prepare(`
      SELECT name FROM categories
      WHERE name = ? COLLATE BINARY
    `).get(value)
  );
const validId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 200;

async function readObject(request: Request) {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? body as Record<string, unknown> : null;
  } catch { return null; }
}

// GET: List documents, or fetch one document and its editor JSON.
export const GET: APIRoute = ({ url }) => {
  const id = url.searchParams.get("id");
  if (id) {
    const item = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as
      | { id: string; title: string; category: string; content: string; updated_at: string }
      | undefined;
    if (!item) return fail("Document not found", 404);
    return Response.json({ ...item, content: JSON.parse(item.content) },
      { headers: { "Cache-Control": "no-store" } });
  }
  const documents = db.prepare(`
    SELECT id, title, category, updated_at FROM documents ORDER BY updated_at DESC
  `).all();
  return Response.json(documents, { headers: { "Cache-Control": "no-store" } });
};

// POST: Create a document.
export const POST: APIRoute = async ({ request }) => {
  const body = await readObject(request);
  if (!body || !validId(body.id) ||
      typeof body.title !== "string" || !body.title.trim() || body.title.length > 200 ||
      !validCategory(body.category)) return fail("Invalid document");
  try {
    db.prepare("INSERT INTO documents (id, title, category) VALUES (?, ?, ?)")
      .run(body.id, body.title.trim(), body.category);
    return Response.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error(error);
    return fail("Could not create document", 500);
  }
};

// PATCH: Save content and title together.
export const PATCH: APIRoute = async ({ request }) => {
  const body = await readObject(request);
  if (!body || !validId(body.id) ||
      typeof body.title !== "string" || !body.title.trim() || body.title.length > 200 ||
      !validCategory(body.category) ||
      !body.content || typeof body.content !== "object" || Array.isArray(body.content) ||
      (body.content as { type?: unknown }).type !== "doc") return fail("Invalid document");
  const content = JSON.stringify(body.content);
  if (content.length > 2_000_000) return fail("Document too large", 413);
  const result = db.prepare(`
    UPDATE documents SET title = ?, category = ?, content = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(body.title.trim(), body.category, content, body.id);
  if (result.changes === 0) return fail("Document not found", 404);
  return Response.json({ success: true });
};

// DELETE: Remove a document (uploaded images aren't deleted automatically).
export const DELETE: APIRoute = async ({ request }) => {
  const body = await readObject(request);
  if (!body || !validId(body.id)) return fail("Invalid document ID");
  const result = db.prepare("DELETE FROM documents WHERE id = ?").run(body.id);
  if (result.changes === 0) return fail("Document not found", 404);
  return Response.json({ success: true });
};
