import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import "./library.css";

type Category = string;
type Summary = { id: string; title: string; category: Category; updated_at: string };
type Document = Summary & { content: JSONContent };

const emptyContent: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export default function Library() {
  const [documents, setDocuments] = useState<Summary[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("Learning");
  const [categories, setCategories] = useState<Category[]>([]);
  const [status, setStatus] = useState("Choose a document or create one.");
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const dirtyRef = useRef(false);
  const activeRef = useRef<string | null>(null);

  // Load categories from the database
  // -----------------------------------------------------------------
  useEffect(() => {
    async function loadCategories() {
      try {
        const response = await fetch("/api/categories", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Could not load categories");
        }

        const data: { name: string; color: string }[] =
          await response.json();

        setCategories(data.map((item) => item.name));

      } catch (error) {
        console.error(error);
      }
    }

    void loadCategories();
  }, []);
  

  function markDirty() {
    dirtyRef.current = true;
    setDirty(true);
    setStatus("Unsaved changes");
  }

  async function uploadImage(file: File) {
    if (!activeRef.current) return;
    const form = new FormData();
    form.append("file", file);
    setStatus("Uploading image...");
    try {
      const response = await fetch("/api/upload", { method: "POST", body: form });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Image upload failed");
      editorRef.current?.chain().focus().setImage({ src: payload.url, alt: file.name }).run();
      markDirty();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Image upload failed");
    }
  }

  const editor = useEditor({
    immediatelyRender: false, // Prevent SSR hydration mismatch in Astro.
    extensions: [StarterKit, Image.configure({ inline: false, allowBase64: false })],
    content: emptyContent,
    onUpdate: () => markDirty(),
    editorProps: {
      attributes: { class: "library-prose", "aria-label": "Document editor" },
      handlePaste(_view, event) {
        const image = Array.from(event.clipboardData?.files ?? [])
          .find((file) => file.type.startsWith("image/"));
        if (!image) return false;
        void uploadImage(image);
        return true;
      },
      handleDrop(_view, event) {
        const image = Array.from(event.dataTransfer?.files ?? [])
          .find((file) => file.type.startsWith("image/"));
        if (!image) return false;
        event.preventDefault();
        void uploadImage(image);
        return true;
      },
    },
  });

  editorRef.current = editor;

  async function refreshList() {
    const response = await fetch("/api/documents", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load documents");
    setDocuments(await response.json());
  }

  useEffect(() => {
    void refreshList().catch((error) => setStatus(error.message));
  }, []);

  async function openDocument(id: string) {
    if (loading || !editor || id === active) return;
    if (dirtyRef.current && !window.confirm("Discard unsaved document changes?")) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/documents?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not open document");
      const document: Document = await response.json();
      editor.commands.setContent(document.content ?? emptyContent);
      setActive(document.id);
      activeRef.current = document.id;
      setTitle(document.title);
      setCategory(document.category);
      dirtyRef.current = false;
      setDirty(false);
      setStatus("Saved");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Load failed");
    } finally { setLoading(false); }
  }

  async function createDocument() {
    if (!editor || loading) return;
    if (dirtyRef.current && !window.confirm("Discard unsaved document changes?")) return;
    const id = crypto.randomUUID();
    setLoading(true);
    try {
      const response = await fetch("/api/documents", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, title: "Untitled", category: "Learning" }),
      });
      if (!response.ok) throw new Error("Could not create document");
      await refreshList();
      editor.commands.setContent(emptyContent);
      setActive(id);
      activeRef.current = id;
      setTitle("Untitled");
      setCategory("Learning");
      dirtyRef.current = false;
      setDirty(false);
      setStatus("New document created");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Create failed");
    } finally { setLoading(false); }
  }

  async function saveDocument() {
    if (!active || !editor || loading) return;
    setLoading(true);
    setStatus("Saving...");
    try {
      const response = await fetch("/api/documents", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: active, title, category, content: editor.getJSON() }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error ?? "Could not save document");
      }
      dirtyRef.current = false;
      setDirty(false);
      setStatus("Saved to SQLite");
      await refreshList();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Save failed");
    } finally { setLoading(false); }
  }

  async function deleteDocument() {
    if (!active || loading || !window.confirm("Delete this document?")) return;
    setLoading(true);
    try {
      const response = await fetch("/api/documents", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: active }),
      });
      if (!response.ok) throw new Error("Could not delete document");
      setActive(null);
      activeRef.current = null;
      editor?.commands.setContent(emptyContent);
      dirtyRef.current = false;
      setDirty(false);
      setTitle("");
      setStatus("Document deleted");
      await refreshList();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Delete failed");
    } finally { setLoading(false); }
  }

  return (
    <div className="library-shell">
      <aside className="library-documents">
        <button type="button" className="library-primary" onClick={() => void createDocument()} disabled={loading || !editor}>
          + New document
        </button>
       {categories.map((group) => (
        <div key={group}>
          <h3>{group}</h3>

          {documents
            .filter((item) => item.category === group)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === active ? "library-selected" : ""}
                onClick={() => void openDocument(item.id)}
              >
                {item.title}
              </button>
            ))}
        </div>
      ))}
      </aside>

      <section className="library-document">
        {!active ? <p>Create a document to start writing.</p> : (
          <>
            <div className="library-details">
              <input aria-label="Document title" className="library-title" value={title}
                onChange={(event) => { setTitle(event.target.value); markDirty(); }} />
              <select aria-label="Category" value={category}
                onChange={(event) => { setCategory(event.target.value as Category); markDirty(); }}>
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div className="library-toolbar" aria-label="Formatting tools">
              <button type="button" onClick={() => editor?.chain().focus().setParagraph().run()}>Text</button>
              <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}>H1</button>
              <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H2</button>
              <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>H3</button>
              <button type="button" onClick={() => editor?.chain().focus().toggleBold().run()}><strong>B</strong></button>
              <button type="button" onClick={() => editor?.chain().focus().toggleItalic().run()}><em>I</em></button>
              <button type="button" onClick={() => editor?.chain().focus().toggleBulletList().run()}>• List</button>
              <button type="button" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1. List</button>
              <button type="button" onClick={() => editor?.chain().focus().toggleBlockquote().run()}>Quote</button>
              <button type="button" onClick={() => fileInput.current?.click()}>Image</button>
              <input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(file); event.target.value = ""; }} />
            </div>
            <EditorContent editor={editor} />
            <div className="library-footer">
              <span role="status">{status}{dirty ? " · not saved" : ""}</span>
              <button type="button" onClick={() => void deleteDocument()} disabled={loading}>Delete</button>
              <button className="library-primary" type="button" onClick={() => void saveDocument()} disabled={loading || !editor}>
                {loading ? "Working..." : "Save document"}
              </button>
            </div>
            <p className="library-hint">Tip: paste or drop images, or use the Image button. Headings are styled centrally in CSS. Save before leaving the page.</p>
          </>
        )}
      </section>
    </div>
  );
}
