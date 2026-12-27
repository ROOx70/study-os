import { apiRequest } from "./api";

export type Category = { id: string; name: string };
export type Book = {
  id: string; title: string; category: Category; categoryId: string; color: string;
  description: string; style: string; createdAt: string; updatedAt: string;
  _count?: { notes: number };
};
export type Part = string | { tag: string; href?: string; children: Part[] };
export type Content = { title: string; body: Part[]; notebookId: string };
export type Note = Content & { id: string; version: number; lastSaveId: string | null };
export type Summary = Omit<Note, "body" | "lastSaveId"> & { notebook: { title: string }; updatedAt: string };
export type Page<T> = { items: T[]; more: boolean };

export const library = {
  categories: () => apiRequest<Category[]>("/library/categories"),
  books: (query = "") => apiRequest<Page<Book>>("/library/notebooks?" + query),
  book: (id: string) => apiRequest<Book>("/library/notebooks/" + id),
  notes: (query = "") => apiRequest<Page<Summary>>("/library/notes?" + query),
  note: (id: string) => apiRequest<Note>("/library/notes/" + id),
  create: (body: Content) => apiRequest<Note>("/library/notes", { method: "POST", body }),
  save: (id: string, body: Content & { saveId: string; version: number }) =>
    apiRequest<{ version: number }>("/library/notes/" + id, { method: "PATCH", body }),
  change: (path: string, body?: unknown, method = "POST") => apiRequest("/library/" + path, { method, body }),
};
