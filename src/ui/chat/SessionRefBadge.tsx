// The s<n> of a tool result or an attached file the model now gets as its session store reference
// (session-store/view): it reads it again with session.read by that.
export function SessionRefBadge({ id }: { id: string }) {
  return (
    <span className="session-ref" title={`Now sent to the model as the reference ${id}: kept for this session, it reads it again with session__read (Settings → Auto-inject → Session store)`}>
      {id}
    </span>
  );
}
