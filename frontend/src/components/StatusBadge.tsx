interface StatusBadgeProps {
  value: string;
}

const LABELS: Record<string, string> = {
  available: "Available",
  on_hold: "On Hold",
  borrowed: "Borrowed",
  lost: "Lost",
  damaged: "Damaged",
  requested: "Requested",
  active: "Active",
  returned: "Returned",
  rejected: "Rejected",
  cancelled: "Cancelled",
  unpaid: "Unpaid",
  paid: "Paid",
  waived: "Waived",
  waiting: "Waiting",
  ready: "Ready for Pickup",
  fulfilled: "Fulfilled",
  expired: "Expired",
  pending: "Pending",
  approved: "Approved",
  received: "Received",
  new: "New",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
  purchase: "Purchase",
  donation: "Donation",
};

export function StatusBadge({ value }: StatusBadgeProps) {
  const normalized = value.toLowerCase();
  const label = LABELS[normalized] ?? value.replace(/_/g, " ");
  return <span className={`badge badge-status-${normalized}`}>{label}</span>;
}
