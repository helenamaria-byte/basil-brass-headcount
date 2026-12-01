import { getStore, setupStatus } from "@/lib/runtime";
import { tokenOk } from "@/lib/rsvp";
import { fmtDateTimeIST } from "@/lib/time";
import { RsvpForm } from "./RsvpForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "RSVP · Basil & Brass Events", robots: { index: false, follow: false } };

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="rs-page">{children}</div>;
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <Shell>
      <div className="rs-card">
        <div className="rs-kicker">Basil &amp; Brass Events · RSVP</div>
        <h1 className="rs-title">{title}</h1>
        <p className="rs-p">{text}</p>
      </div>
    </Shell>
  );
}

export default async function Rsvp({ params, searchParams }: { params: Promise<{ gid: string }>; searchParams: Promise<{ t?: string; a?: string }> }) {
  const { gid } = await params;
  const { t, a } = await searchParams;
  if (!setupStatus().db) return <Message title="Not available right now" text="Please reply to the invitation email instead." />;
  if (!tokenOk(gid, t)) return <Message title="This link isn't valid" text="Please use the button in your invitation email, or simply reply to it in your own words." />;
  const store = getStore();
  const guest = await store.getGuestById(gid);
  const run = guest ? await store.getRun(guest.run_id) : null;
  if (!guest || !run) return <Message title="We couldn't find your invitation" text="Please reply to the invitation email instead." />;
  if (run.status === "superseded") return <Message title="This invitation has been replaced" text="The host sent a newer invitation for this event. Please use the newest email." />;
  if (run.status !== "active" || (run.closes_at && Date.now() >= new Date(run.closes_at).getTime()))
    return <Message title="RSVPs have closed" text={`Replies for ${run.event_name || run.event_id} closed at ${fmtDateTimeIST(run.closes_at)}. If you still hope to come, please contact your host.`} />;

  // Prefill with their earlier answer (if any), or with what they tapped in the email.
  const diet: Record<string, number> = {};
  for (const d of guest.dietary ?? []) diet[d.category] = d.count;
  const answer: "yes" | "no" | null = guest.state === "yes" ? "yes" : guest.state === "no" ? "no" : a === "yes" || a === "no" ? a : null;

  return (
    <Shell>
      <RsvpForm
        gid={gid}
        t={t!}
        name={guest.name}
        eventName={run.event_name || run.event_id}
        eventId={run.event_id}
        closes={fmtDateTimeIST(run.closes_at)}
        initial={{ answer: a === "yes" || a === "no" ? a : answer, plus: guest.state === "yes" ? guest.plus_ones : 0, diet: guest.state === "yes" ? diet : {} }}
      />
    </Shell>
  );
}
