import { api } from "../../shared/types";

export const maxAttachmentBytes = 15 * 1024 * 1024;

export async function uploadAttachment(file: File): Promise<{ path: string }> {
  if (file.size > maxAttachmentBytes) throw new Error("Attachments can be up to 15 MB.");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read this file."));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
  return api("/assets", {
    method: "POST",
    body: JSON.stringify({ name: file.name, contentType: file.type || "application/octet-stream", data }),
  });
}
