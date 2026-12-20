// Every widget says what it is: Learnora's own model, never an official DBE
// illustration, and whether a specialist has approved it yet.
export type ReviewState = 'draft' | 'in_review' | 'approved' | 'withdrawn';

const STATUS: Record<ReviewState, string> = {
  draft: 'Awaiting specialist review',
  in_review: 'In specialist review',
  approved: 'Approved by a subject specialist',
  withdrawn: 'Withdrawn',
};

export default function Provenance({ status, version }: { status: ReviewState; version: string }) {
  return (
    <p className="vw-provenance">
      <span>Learnora interactive model v{version}</span>
      <span>Not an official DBE illustration</span>
      <span className={status === 'approved' ? undefined : 'vw-status'}>{STATUS[status]}</span>
    </p>
  );
}
