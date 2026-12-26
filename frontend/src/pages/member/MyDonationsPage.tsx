import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { catalogApi } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { donationsApi } from "../../api/donations";
import type { CopyCondition } from "../../api/types";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";

const CONDITIONS: CopyCondition[] = ["new", "good", "fair", "poor", "damaged"];

export function MyDonationsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [title, setTitle] = useState("");
  const [authorsText, setAuthorsText] = useState("");
  const [isbn, setIsbn] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [publisher, setPublisher] = useState("");
  const [publicationYear, setPublicationYear] = useState("");
  const [condition, setCondition] = useState<CopyCondition>("good");
  const [donorNotes, setDonorNotes] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => catalogApi.listCategories(),
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["my-donations", page],
    queryFn: () => donationsApi.list({ page, page_size: 12 }),
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      donationsApi.submit({
        title: title.trim(),
        authors_text: authorsText.trim(),
        isbn: isbn.trim() || null,
        category: categoryId ? Number(categoryId) : null,
        publisher: publisher.trim(),
        publication_year: publicationYear.trim() ? Number(publicationYear) : null,
        condition,
        donor_notes: donorNotes.trim(),
      }),
    onSuccess: (created) => {
      setTitle("");
      setAuthorsText("");
      setIsbn("");
      setCategoryId("");
      setPublisher("");
      setPublicationYear("");
      setCondition("good");
      setDonorNotes("");
      setFeedback({
        type: "success",
        text: `Donation proposal for "${created.title}" submitted for librarian review.`,
      });
      queryClient.invalidateQueries({ queryKey: ["my-donations"] });
      queryClient.invalidateQueries({ queryKey: ["member-dashboard"] });
    },
    onError: (err) => setFeedback({ type: "error", text: err instanceof ApiError ? err.message : "Could not submit donation." }),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    submitMutation.mutate();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Book Donations</h1>
          <p className="page-subtitle">
            Submit books you would like to donate. Copies enter the catalog only after approval and physical receipt.
          </p>
        </div>
      </div>

      {feedback && (
        <div className={`alert alert-${feedback.type}`} role="alert">
          {feedback.text}
        </div>
      )}

      <div className="card">
        <h2>Submit a Donation</h2>
        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="form-row-2">
            <div className="field">
              <label htmlFor="don-title">Book title</label>
              <input id="don-title" className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="don-authors">Authors (comma-separated)</label>
              <input
                id="don-authors"
                className="input"
                required
                placeholder="Robert C. Martin"
                value={authorsText}
                onChange={(e) => setAuthorsText(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="don-isbn">ISBN (optional)</label>
              <input id="don-isbn" className="input" placeholder="978-0-13-449416-6" value={isbn} onChange={(e) => setIsbn(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="don-category">Suggested category (optional)</label>
              <select id="don-category" className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Let librarian assign…</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="don-condition">Condition</label>
              <select
                id="don-condition"
                className="select"
                value={condition}
                onChange={(e) => setCondition(e.target.value as CopyCondition)}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="don-year">Publication year (optional)</label>
              <input
                id="don-year"
                type="number"
                className="input"
                min={1400}
                max={2100}
                value={publicationYear}
                onChange={(e) => setPublicationYear(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="don-publisher">Publisher (optional)</label>
            <input id="don-publisher" className="input" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="don-notes">Notes about the book</label>
            <textarea id="don-notes" className="textarea" rows={2} value={donorNotes} onChange={(e) => setDonorNotes(e.target.value)} />
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={submitMutation.isPending}>
              {submitMutation.isPending ? "Submitting…" : "Submit Donation"}
            </button>
          </div>
        </form>
      </div>

      <div className="card section-gap">
        <h2>My Donation History</h2>
        {isLoading && <p>Loading donations…</p>}
        {isError && <div className="alert alert-error" role="alert">Could not load donations.</div>}
        {data && data.results.length === 0 && (
          <div className="empty-state">You have not submitted any donations yet.</div>
        )}
        {data && data.results.length > 0 && (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Authors</th>
                    <th>Condition</th>
                    <th>Status</th>
                    <th>Catalog Copy</th>
                    <th>Review Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((don) => (
                    <tr key={don.id}>
                      <td>
                        {don.resolved_book ? (
                          <Link to={`/catalog/${don.resolved_book}`}>{don.title}</Link>
                        ) : (
                          don.title
                        )}
                      </td>
                      <td>{don.authors_text}</td>
                      <td><StatusBadge value={don.condition} /></td>
                      <td><StatusBadge value={don.status} /></td>
                      <td className="mono">{don.created_copy_barcode ?? "—"}</td>
                      <td>{don.review_notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={12} totalCount={data.count} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
