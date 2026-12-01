import Link from "next/link";
import { Tour } from "@/components/Tour";

export const metadata = { title: "Tour · Basil & Brass" };

export default function TourPage() {
  return (
    <div className="col" style={{ maxWidth: 1000 }}>
      <div>
        <Link href="/" className="back">
          ← Home
        </Link>
        <h1 className="display" style={{ marginBottom: 6 }}>
          The whole flow, front and back, in about a minute
        </h1>
        <p className="sub" style={{ margin: 0 }}>
          Watch the cursor: upload, the email going out through Gmail, a guest's inbox and reply, the desk reading it, the live summary, the final headcount, and the Excel the host sends to the caterer.
        </p>
      </div>
      <Tour />
    </div>
  );
}
