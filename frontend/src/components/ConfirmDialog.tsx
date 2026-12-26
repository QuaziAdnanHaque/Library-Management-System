import { useEffect, useId, useRef, useState } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  noteLabel?: string;
  notePlaceholder?: string;
  initialNote?: string;
  noteRequired?: boolean;
  isSubmitting?: boolean;
  error?: string | null;
  onConfirm: (note: string) => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "danger",
  noteLabel,
  notePlaceholder,
  initialNote = "",
  noteRequired = false,
  isSubmitting = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const noteId = useId();
  const [note, setNote] = useState(initialNote);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setNote(initialNote);
    }
  }, [open, initialNote]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.classList.add("no-scroll");

    const dialog = dialogRef.current;
    const noteEl = dialog?.querySelector<HTMLTextAreaElement>("textarea");
    const focusables = dialog ? Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)) : [];
    (noteEl ?? focusables[0] ?? dialog)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!isSubmitting) onCancel();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const firstEl = items[0]!;
      const lastEl = items[items.length - 1]!;
      if (event.shiftKey) {
        if (document.activeElement === firstEl || !dialog.contains(document.activeElement)) {
          event.preventDefault();
          lastEl.focus();
        }
      } else if (document.activeElement === lastEl || !dialog.contains(document.activeElement)) {
        event.preventDefault();
        firstEl.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.classList.remove("no-scroll");
      previousFocusRef.current?.focus();
    };
  }, [open, isSubmitting, onCancel]);

  if (!open) return null;

  const disabled = isSubmitting || (noteRequired && !note.trim());

  return (
    <div
      className="overlay-backdrop overlay-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className="dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h2 id={titleId} className="dialog-title">{title}</h2>
        <p className="dialog-description">{description}</p>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        {noteLabel && (
          <div className="field dialog-field">
            <label htmlFor={noteId}>{noteLabel}</label>
            <textarea
              id={noteId}
              className="textarea"
              rows={3}
              placeholder={notePlaceholder}
              required={noteRequired}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn btn-secondary" disabled={isSubmitting} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`}
            disabled={disabled}
            onClick={() => onConfirm(note.trim())}
          >
            {isSubmitting ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
