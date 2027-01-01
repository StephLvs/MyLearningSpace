import type { APIRoute } from "astro";
import db from "../../lib/db";

export const prerender = false;

// Retrieve all categories
// -----------------------------------------------------------------
export const GET: APIRoute = () => {
  const categories = db.prepare(`
    SELECT name FROM categories ORDER BY rowid
  `).all() as { name: string }[];

  return Response.json(
    categories.map((category) => category.name)
  );
};

// Create a new category
// -----------------------------------------------------------------
export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);

  if (
    typeof body?.name !== "string" ||
    !body.name.trim() ||
    body.name.trim().length > 50
  ) {
    return Response.json(
      { error: "Invalid category name" },
      { status: 400 }
    );
  }

  const name = body.name.trim();

  const result = db.prepare(`
    INSERT OR IGNORE INTO categories (name)
    VALUES (?)
  `).run(name);

  if (result.changes === 0) {
    return Response.json(
      { error: "Category already exists" },
      { status: 409 }
    );
  }

  return Response.json({ success: true });
};