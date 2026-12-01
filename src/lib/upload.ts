import { config } from "./config";

/** Reads an uploaded file from a multipart form (field "file") or a raw body. Shared by upload and preview. */
export async function readUpload(req: Request): Promise<{ bytes: Uint8Array; fileName: string | null } | { error: string; status: number }> {
  const ct = req.headers.get("content-type") ?? "";
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > config.MAX_FILE_BYTES + 64 * 1024) return { error: `The file is larger than ${config.MAX_FILE_BYTES / 1024 / 1024} MB.`, status: 413 };
  if (ct.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return { error: "Could not read the upload. Send the file as multipart/form-data in a field named 'file'.", status: 400 };
    }
    const f = form.get("file") ?? [...form.values()].find((v) => typeof v === "object");
    if (!f || typeof f === "string") return { error: "No file found. Send the Excel file in a form field named 'file'.", status: 400 };
    const file = f as File;
    return { bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name || null };
  }
  const buf = new Uint8Array(await req.arrayBuffer());
  const name = new URL(req.url).searchParams.get("filename") ?? req.headers.get("x-filename");
  return { bytes: buf, fileName: name };
}
