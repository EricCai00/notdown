import { parse } from "@plist/binary.parse";
import { openNoteArchive } from "./archive";
import { notePaper } from "./paper";

export interface InkStroke {
  path: string;
  width: number;
  color: string;
  top: number;
  bottom: number;
}
export interface NoteResource {
  name: string;
  type: string;
  blob: Blob;
}
export function readNote(bytes: Uint8Array) {
  const { files, session } = openNoteArchive(bytes, true);
  const data = files[session];
  const archive = parse(data.slice().buffer) as Record<string, any>;
  const objects = archive?.$objects;
  if (!Array.isArray(objects))
    throw new Error("Unsupported Notability session.");
  const ref = (value: any) =>
    value && typeof value === "object" && Object.hasOwn(value, "CF$UID")
      ? objects[Number(value.CF$UID)]
      : value;
  const root = ref(archive.$top?.root ?? archive.$top?.$0);
  const rich = ref(root?.richText);
  if (!rich) throw new Error("No readable Notability note content.");
  const paper = ref(
    ref(root.NBNoteTakingSessionDocumentPaperLayoutModelKey)
      ?.documentPaperAttributes,
  );
  const width =
    Number(ref(ref(rich.reflowState)?.pageWidthInDocumentCoordsKey)) || 768;
  if (!Number.isFinite(width) || width < 10 || width > 10000)
    throw new Error("Invalid handwriting page width.");
  const portraitRatio = ref(paper?.paperSize) === "a4" ? 841.89 / 595.28
    : ref(paper?.paperSizingBehavior) === "staticWidth" ? 792 / 612 : 803.25 / 612;
  const background = notePaper(ref(paper?.paperIdentifier), ref(paper?.lineStyle2),
    ref(root.paperIndex), ref(paper?.lineStyle) ?? ref(root.paperLineStyle));
  const height =
    width *
    (ref(paper?.paperOrientation) === "landscape"
      ? 1 / portraitRatio
      : portraitRatio);
  const hash = ref(ref(rich["Handwriting Overlay"])?.SpatialHash);
  const strokes: InkStroke[] = [];
  const field = (key: string) => {
    const value = ref(hash?.[key]);
    return new DataView(
      value instanceof ArrayBuffer ? value : new ArrayBuffer(0),
    );
  };
  const points = field("curvespoints"),
    counts = field("curvesnumpoints"),
    widths = field("curveswidth"),
    colors = field("curvescolors");
  if (
    points.byteLength % 8 ||
    counts.byteLength % 4 ||
    points.byteLength > 16 * 1024 * 1024
  )
    throw new Error("Invalid or oversized Notability stroke data.");
  let offset = 0,
    extent = 0;
  for (let i = 0; i < counts.byteLength / 4; i++) {
    const count = counts.getUint32(i * 4, true);
    if (offset + count * 8 > points.byteLength)
      throw new Error("Incomplete Notability stroke.");
    let path = "",
      top = Infinity,
      bottom = -Infinity;
    const cubic = count > 1 && (count - 1) % 3 === 0;
    for (let j = 0; j < count; j++, offset += 8) {
      const x = points.getFloat32(offset, true),
        y = points.getFloat32(offset + 4, true);
      if (!Number.isFinite(x) || !Number.isFinite(y))
        throw new Error("Invalid Notability stroke coordinates.");
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const op = !j ? "M" : cubic ? (j % 3 === 1 ? "C" : " ") : "L";
      path += op + Number(x.toFixed(2)) + " " + Number(y.toFixed(2));
    }
    if (!count) continue;
    if (count === 1) path += "l0.01 0";
    const size =
      widths.byteLength >= i * 4 + 4 ? widths.getFloat32(i * 4, true) : 1;
    const color =
      colors.byteLength >= i * 4 + 4
        ? "#" +
          colors
            .getUint32(i * 4)
            .toString(16)
            .padStart(8, "0")
        : "#222222";
    strokes.push({
      path,
      top,
      bottom,
      width: Number.isFinite(size) && size > 0 ? size : 1,
      color,
    });
    extent = Math.max(extent, bottom);
  }
  if (offset !== points.byteLength)
    throw new Error("Incomplete Notability stroke lengths.");
  const collection = (value: any): any[] => ref(value)?.["NS.objects"] ?? [];
  const attributed = ref(rich.attributedString);
  const stringIndex = (attributed?.["NS.keys"] ?? []).findIndex(
    (key: any) => ref(key) === "stringKey",
  );
  let text = ref(collection(attributed)[stringIndex]);
  if (typeof text !== "string") text = ref(text?.["NS.string"]);
  // Page layout entries are archived NSDictionary objects. The array order is
  // document order, while each entry references a one-based page in its own PDF.
  const layout = collection(rich.pageLayoutArray);
  const pdfPages = layout.map(value => {
    const entry = ref(value);
    const field = (key: string) => {
      const index = entry?.["NS.keys"]?.findIndex((item: unknown) => ref(item) === key) ?? -1;
      return ref(index >= 0 ? entry["NS.objects"]?.[index] : entry?.[key]);
    };
    const file = ref(field("kPageLayoutPDFFileKey")?.pdfFileName);
    const page = field("kPageLayoutPDFPageNumberKey");
    return typeof file === "string" && Number.isSafeInteger(page) && page >= 1 ? { file, page: Number(page) } : null;
  });
  const layoutPages = layout.length;
  const pageCount = Math.max(1, layoutPages, Math.ceil(extent / height));
  if (pageCount > 4096)
    throw new Error("Notability preview exceeds 4096 pages.");
  const folder = session.slice(0, -"Session.plist".length);
  const resources: NoteResource[] = [];
  for (const [path, raw] of Object.entries(files)) {
    if (!path.startsWith(folder)) continue;
    const name = path.slice(folder.length);
    const file =
      /^(Images|PDFs|Recordings)\/([^/]+)\.(jpg|jpeg|png|pdf|m4a|mp3|aac|wav)$/i.exec(
        name,
      );
    if (!file) continue;
    const type = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      pdf: "application/pdf",
      m4a: "audio/mp4",
      mp3: "audio/mpeg",
      aac: "audio/aac",
      wav: "audio/wav",
    }[file[3].toLowerCase()]!;
    resources.push({
      name: name.slice(name.indexOf("/") + 1),
      type,
      blob: new Blob([raw.slice().buffer], { type }),
    });
  }
  const extraObjects = !!(
    ref(hash?.shapes)?.byteLength ||
    collection(hash?.groupsArrays).length ||
    collection(rich.mediaObjects).length
  );
  return {
    width,
    height,
    pageCount,
    background,
    pdfPages,
    inkBottom: extent,
    strokes,
    text: typeof text === "string" ? text : "",
    resources,
    extraObjects,
  };
}
export type NotabilityNote = ReturnType<typeof readNote>;
