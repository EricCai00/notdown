export interface NotePaper {
  fill: string;
  ruleColor: string;
  ruling: "plain" | "lines" | "grid";
  /** Distances are fractions of the page width, in the note's coordinate system. */
  spacing: number;
  fullWidth: boolean;
  centerRows: boolean;
}

export function notePaper(identifier: unknown, style: unknown, index: unknown, lineStyle: unknown): NotePaper | undefined {
  const id = typeof identifier === "string" ? identifier : typeof index === "number" ? `Legacy:${index + 1}` : undefined;
  if (!id && !style && typeof lineStyle !== "number") return;
  const green = id === "Legacy:4";
  // Legacy 4 and 13 are the mint and white papers. Rule pitches and colors
  // were measured against Notability's own page previews at 576 px width.
  const paper: NotePaper = {
    fill: green ? "#d4ebcf" : "#ffffff", ruleColor: green ? "#9fd2a8" : "#ccdaea",
    ruling: "plain", spacing: 0, fullWidth: false, centerRows: false,
  };
  if (typeof style === "string") {
    const modern = /^(Lines|Grid):(true|false):(true|false):([\d.]+)$/.exec(style);
    if (modern) {
      const spacing = Number(modern[4]) / 8.5;
      if (Number.isFinite(spacing) && spacing >= 1 / 512 && spacing <= 1) {
        return { ...paper, ruling: modern[1] === "Grid" ? "grid" : "lines", spacing,
          fullWidth: modern[3] === "true", centerRows: modern[2] === "true" };
      }
    }
  }
  if (lineStyle === 1 || lineStyle === 2 || style === "Lines:1.0")
    return { ...paper, ruling: "lines", spacing: lineStyle === 1 ? 0.02625 : 0.0525 };
  return paper;
}

export function drawRuling(svg: SVGSVGElement, paper: NotePaper, width: number, height: number, top: number) {
  if (paper.ruling === "plain") return;
  const pitch = paper.spacing * width;
  const inset = paper.fullWidth ? 0 : width / 32;
  const startY = pitch + (paper.centerRows ? (height % pitch) / 2 : 0);
  const lines: string[] = [];
  for (let y = startY; y < height - (paper.centerRows ? pitch / 2 : 0); y += pitch)
    lines.push(`M${inset} ${top + y}h${width - 2 * inset}`);
  if (paper.ruling === "grid") {
    for (let x = (width % pitch) / 2; x < width; x += pitch) lines.push(`M${x} ${top}v${height}`);
  }
  const rules = document.createElementNS("http://www.w3.org/2000/svg", "path");
  rules.classList.add("notability-ruling");
  rules.setAttribute("d", lines.join(""));
  rules.setAttribute("stroke", paper.ruleColor);
  rules.setAttribute("stroke-width", String(width / 650));
  svg.append(rules);
}
