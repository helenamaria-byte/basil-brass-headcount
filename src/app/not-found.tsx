import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card" style={{ marginTop: 24 }}>
      <h1 className="display" style={{ fontSize: 34 }}>We couldn't find that page</h1>
      <p className="sub">The event may have a different link. All events are listed on the Events tab.</p>
      <div className="row">
        <Link className="btn brass" href="/events">
          Events
        </Link>
        <Link className="btn ghost" href="/">
          Home
        </Link>
      </div>
    </div>
  );
}
