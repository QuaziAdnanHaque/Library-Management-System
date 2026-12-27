import { apiRequest } from "./client";
import type {
  Author,
  Book,
  BookCopy,
  Category,
  CopyCondition,
  CopyStatus,
  PaginatedResponse,
} from "./types";

export interface BookListParams {
  search?: string;
  category?: string;
  available?: string;
  ordering?: string;
  page?: number;
  page_size?: number;
}

export interface BookWritePayload {
  title: string;
  isbn?: string | null;
  category: number;
  author_ids?: number[];
  author_names?: string[];
  publisher?: string;
  publication_year?: number | null;
  description?: string;
}

export interface CopyCreatePayload {
  book: number;
  barcode?: string;
  condition: CopyCondition;
  status: CopyStatus;
  notes?: string;
}

export interface CopyUpdatePayload {
  condition?: CopyCondition;
  status?: CopyStatus;
  notes?: string;
}

function toQueryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export const catalogApi = {
  listCategories(search?: string): Promise<Category[]> {
    return apiRequest<Category[]>(`/categories/${toQueryString({ search })}`, { skipAuth: true });
  },

  createCategory(payload: { name: string; description?: string }): Promise<Category> {
    return apiRequest<Category>("/categories/", { method: "POST", body: payload });
  },

  deleteCategory(id: number): Promise<void> {
    return apiRequest<void>(`/categories/${id}/`, { method: "DELETE" });
  },

  listAuthors(search?: string): Promise<PaginatedResponse<Author>> {
    return apiRequest<PaginatedResponse<Author>>(
      `/authors/${toQueryString({ search, page_size: 100 })}`,
      { skipAuth: true },
    );
  },

  createAuthor(payload: { name: string; bio?: string }): Promise<Author> {
    return apiRequest<Author>("/authors/", { method: "POST", body: payload });
  },

  deleteAuthor(id: number): Promise<void> {
    return apiRequest<void>(`/authors/${id}/`, { method: "DELETE" });
  },

  listBooks(params: BookListParams = {}): Promise<PaginatedResponse<Book>> {
    return apiRequest<PaginatedResponse<Book>>(
      `/books/${toQueryString({
        search: params.search,
        category: params.category,
        available: params.available,
        ordering: params.ordering,
        page: params.page,
        page_size: params.page_size,
      })}`,
      { skipAuth: true },
    );
  },

  getBook(id: number): Promise<Book> {
    return apiRequest<Book>(`/books/${id}/`, { skipAuth: true });
  },

  createBook(payload: BookWritePayload): Promise<Book> {
    return apiRequest<Book>("/books/", { method: "POST", body: payload });
  },

  updateBook(id: number, payload: Partial<BookWritePayload>): Promise<Book> {
    return apiRequest<Book>(`/books/${id}/`, { method: "PATCH", body: payload });
  },

  deleteBook(id: number): Promise<void> {
    return apiRequest<void>(`/books/${id}/`, { method: "DELETE" });
  },

  listBookCopies(bookId: number): Promise<BookCopy[]> {
    return apiRequest<BookCopy[]>(`/books/${bookId}/copies/`);
  },

  createCopy(payload: CopyCreatePayload): Promise<BookCopy> {
    return apiRequest<BookCopy>("/copies/", { method: "POST", body: payload });
  },

  updateCopy(id: number, payload: CopyUpdatePayload): Promise<BookCopy> {
    return apiRequest<BookCopy>(`/copies/${id}/`, { method: "PATCH", body: payload });
  },

  deleteCopy(id: number): Promise<void> {
    return apiRequest<void>(`/copies/${id}/`, { method: "DELETE" });
  },
};
