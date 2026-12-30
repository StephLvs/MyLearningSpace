import type { APIRoute } from "astro";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export const prerender = false;

// Upload images into a private, ignored local folder (never under public/).
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Image required" }, { status: 400 });
  const formats: Record<string, string> = {
    "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  };
  const extension = formats[file.type];
  if (!extension || file.size === 0 || file.size > 10 * 1024 * 1024) {
    return Response.json({ error: "Use a PNG, JPG, WEBP or GIF image under 10 MB" }, { status: 400 });
  }
  const data = Buffer.from(await file.arrayBuffer());
  const validSignature = extension === "png" ? data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : extension === "jpg" ? data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
    : extension === "gif" ? ["GIF87a", "GIF89a"].includes(data.subarray(0, 6).toString("ascii"))
    : data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP";
  if (!validSignature) return Response.json({ error: "Invalid image file" }, { status: 400 });
  const directory = join(process.cwd(), "uploads");
  await mkdir(directory, { recursive: true });
  const name = `${randomUUID()}.${extension}`;
  await writeFile(join(directory, name), data, { flag: "wx" });
  return Response.json({ url: `/api/uploads/${name}` }, { status: 201 });
};
