interface StatusBadgeProps {
  value: string;
  label?: string;
}

const LABELS: Record<string, string> = {
  available: "Available",
  unavailable: "Unavailable",
  on_hold: "On hold",
  borrowed: "Borrowed",
  lost: "Lost",
  damaged: "Damaged",
  overdue: "Overdue",
  blocked: "Blocked",
  requested: "Pending issue",
  active: "Active",
  returned: "Returned",
  rejected: "Rejected",
  cancelled: "Cancelled",
  unpaid: "Unpaid",
  paid: "Paid",
  waived: "Waived",
  waiting: "Waiting",
  ready: "Ready for pickup",
  fulfilled: "Fulfilled",
  expired: "Expired",
  pending: "Pending review",
  approved: "Approved",
  received: "Received",
  new: "New",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
  purchase: "Purchase",
  donation: "Donation",
};

export function StatusBadge({ value, label }: StatusBadgeProps) {
  const normalized = value.toLowerCase();
  const text = label ?? LABELS[normalized] ?? value.replace(/_/g, " ");
  return <span className={`badge badge-status-${normalized}`}>{text}</span>;
}
