"use client";

import Link from "next/link";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card" style={{ marginTop: 24 }}>
      <h1 className="display" style={{ fontSize: 34 }}>Something went wrong showing this page</h1>
      <p className="sub">The desk keeps running in the background; nothing was lost. Try again in a moment.</p>
      <div className="row">
        <button className="btn brass" type="button" onClick={() => reset()}>
          Try again
        </button>
        <Link className="btn ghost" href="/">
          Home
        </Link>
      </div>
    </div>
  );
}
