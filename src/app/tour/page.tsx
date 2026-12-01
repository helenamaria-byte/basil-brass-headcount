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
          The whole flow in 45 seconds
        </h1>
        <p className="sub" style={{ margin: 0 }}>
          Watch the cursor: upload, confirm, guests reply, the desk understands, seating, final headcount, Excel for the caterer.
        </p>
      </div>
      <Tour />
    </div>
  );
}
