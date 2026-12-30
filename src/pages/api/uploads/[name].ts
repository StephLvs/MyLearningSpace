import type { APIRoute } from "astro";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const prerender = false;

// Serve only known image filenames from the private uploads directory.
export const GET: APIRoute = async ({ params }) => {
  const name = params.name ?? "";
  if (!/^[0-9a-f-]{36}\.(png|jpg|webp|gif)$/.test(name)) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const buffer = await readFile(join(process.cwd(), "uploads", name));
    const ext = name.split(".").pop();
    const mime = ext === "jpg" ? "image/jpeg" : ext === "png" ? "image/png"
      : ext === "gif" ? "image/gif" : "image/webp";
    return new Response(new Uint8Array(buffer), {
      headers: { "Content-Type": mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
};
