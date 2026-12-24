'use client';

/** Shown when a page cannot load, for example because the API is down. */
export default function ErrorPage() {
  return (
    <section className="card" role="alert">
      <h1>Something went wrong</h1>
      <p>We could not load this page. Please try again in a moment.</p>
      <button
        type="button"
        className="button"
        onClick={() => {
          window.location.reload();
        }}
      >
        Try again
      </button>
    </section>
  );
}
