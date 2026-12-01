import { redirect } from "next/navigation";

// Uploading lives on the home page now.
export default function NewEvent() {
  redirect("/#upload");
}
