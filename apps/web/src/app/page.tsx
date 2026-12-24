import Link from 'next/link';

export default function HomePage() {
  return (
    <section className="hero">
      <h1>Guides and playbooks, for members</h1>
      <p>Join with your email to read practical guides and worked pricing examples.</p>
      <p className="actions">
        <Link href="/join" className="button">
          Join now
        </Link>
        <Link href="/sign-in">I already have an account</Link>
      </p>
    </section>
  );
}
