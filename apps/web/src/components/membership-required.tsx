/** Shown to someone who is signed in but has no active membership. */
export function MembershipRequired() {
  return (
    <section className="card">
      <h1>Membership required</h1>
      <p>You are signed in, but an active membership is needed to view this content.</p>
    </section>
  );
}
