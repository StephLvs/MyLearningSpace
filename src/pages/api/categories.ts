import type { APIRoute } from "astro";
import db from "../../lib/db";

export const prerender = false;

// Retrieve all categories
// -----------------------------------------------------------------
export const GET: APIRoute = () => {
  const categories = db.prepare(`
    SELECT name, color
    FROM categories
    ORDER BY rowid
  `).all();

  return Response.json(categories);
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
  const color = body.color;
  if (
    typeof color !== "string" ||
    !/^#[0-9a-fA-F]{6}$/.test(color)
    ) {
    return Response.json(
        { error: "Invalid category color" },
        { status: 400 }
    );
    }

  const result = db.prepare(`
  INSERT OR IGNORE INTO categories (name, color)
  VALUES (?, ?)
  `).run(name, color);

  if (result.changes === 0) {
    return Response.json(
      { error: "Category already exists" },
      { status: 409 }
    );
  }

  return Response.json({ success: true });
};

// Delete a category
// -----------------------------------------------------------------
export const DELETE: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);

  if (typeof body?.name !== "string") {
    return Response.json(
      { error: "Invalid category name" },
      { status: 400 }
    );
  }

  const name = body.name.trim();

  if (["learning", "art"].includes(name.toLowerCase())) {
    return Response.json(
      { error: "Default categories cannot be deleted" },
      { status: 400 }
    );
  }

  try {
    const result = db.prepare(`
      DELETE FROM categories WHERE name = ?
    `).run(name);

    if (result.changes === 0) {
      return Response.json(
        { error: "Category not found" },
        { status: 404 }
      );
    }

    return Response.json({ success: true });

  } catch (error) {
    console.error(error);

    if (
      (error as { code?: string }).code ===
      "SQLITE_CONSTRAINT_FOREIGNKEY"
    ) {
      return Response.json(
        { error: "Remove the projects and documents in this category first" },
        { status: 409 }
      );
    }

    return Response.json(
      { error: "Could not delete category" },
      { status: 500 }
    );
  }
};

// Edit an existing category
// -----------------------------------------------------------------
export const PATCH: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);

  if (
    typeof body?.oldName !== "string" ||
    typeof body?.name !== "string" ||
    !body.name.trim() ||
    body.name.trim().length > 50 ||
    typeof body.color !== "string" ||
    !/^#[0-9A-Fa-f]{6}$/.test(body.color)
  ) {
    return Response.json(
      { error: "Invalid category name or color" },
      { status: 400 }
    );
  }

  const oldName = body.oldName;
  const name = body.name.trim();
  const color = body.color;

  const existing = db.prepare(`
    SELECT name FROM categories
    WHERE name = ?
  `).get(oldName);

  if (!existing) {
    return Response.json(
      { error: "Category not found" },
      { status: 404 }
    );
  }

  const duplicate = db.prepare(`
    SELECT name FROM categories
    WHERE name = ? AND name <> ?
  `).get(name, oldName);

  if (duplicate) {
    return Response.json(
      { error: "Category already exists" },
      { status: 409 }
    );
  }

  try {
    db.transaction(() => {
      // Verify foreign keys at the end of the transaction
      db.pragma("defer_foreign_keys = ON");

      // Update the category
      db.prepare(`
        UPDATE categories
        SET name = ?, color = ?
        WHERE name = ?
      `).run(name, color, oldName);

      // Update the associated projects
      db.prepare(`
        UPDATE projects
        SET category = ?
        WHERE category = ?
      `).run(name, oldName);

      // Update the associated Library documents
      const documentsTable = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type = 'table' AND name = 'documents'
      `).get();

      if (documentsTable) {
        db.prepare(`
          UPDATE documents
          SET category = ?
          WHERE category = ?
        `).run(name, oldName);
      }
    })();

    return Response.json({ success: true });

  } catch (error) {
    console.error(error);

    return Response.json(
      { error: "Could not update category" },
      { status: 500 }
    );
  }
};