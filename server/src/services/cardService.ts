import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import type { IProjectLanguage } from "../models/Project.js";

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_ROOT = path.resolve(CURRENT_DIR, "../../uploads");
export const CARDS_DIR = path.join(UPLOADS_ROOT, "cards");
export const CUSTOM_IMAGES_DIR = path.join(UPLOADS_ROOT, "custom");

const LANGUAGE_COLORS = [
  "#38bdf8",
  "#818cf8",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#94a3b8",
];

export interface ProjectCardInput {
  contentId: string;
  name: string;
  fullName: string;
  summary: string;
  url: string;
  stars: number;
  commitCount: number;
  languages: IProjectLanguage[];
}

const escapeXml = (value: string): string => {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
};

const wrapText = (
  text: string,
  maxCharsPerLine: number,
  maxLines: number
): string[] => {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!word) {
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;

    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        break;
      }
      current = word;
    } else {
      lines.push(`${word.slice(0, maxCharsPerLine - 3)}...`);
      if (lines.length >= maxLines) {
        current = "";
        break;
      }
      current = "";
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  const joined = lines.join(" ");
  const original = words.join(" ");
  const lastIndex = lines.length - 1;

  if (lastIndex >= 0 && joined.length < original.length) {
    const lastLine = lines[lastIndex] ?? "";
    lines[lastIndex] =
      lastLine.length > maxCharsPerLine - 3
        ? `${lastLine.slice(0, maxCharsPerLine - 3).trimEnd()}...`
        : `${lastLine}...`;
  }

  return lines.length > 0 ? lines : [""];
};

const formatDisplayUrl = (url: string): string => {
  const stripped = url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return stripped.length > 52 ? `${stripped.slice(0, 49)}...` : stripped;
};

const buildCardSvg = (input: ProjectCardInput): string => {
  const width = 1200;
  const height = 630;
  const barWidth = 1040;
  const barX = 80;
  const barY = 415;

  const title =
    input.name.length > 34 ? `${input.name.slice(0, 31)}...` : input.name;
  const fullName =
    input.fullName.length > 48
      ? `${input.fullName.slice(0, 45)}...`
      : input.fullName;
  const summaryLines = wrapText(input.summary, 66, 3);
  const displayUrl = formatDisplayUrl(input.url);

  const topLanguages = input.languages.slice(0, 4);
  const totalShownPct = topLanguages.reduce(
    (sum, lang) => sum + lang.percentage,
    0
  );

  // Build proportional language bar segments from real GitHub percentages
  let currentX = barX;
  const barSegments: string[] = [];

  if (topLanguages.length === 0 || totalShownPct <= 0) {
    barSegments.push(
      `<rect x="${barX}" y="${barY}" width="${barWidth}" height="12" rx="6" fill="#334155" />`
    );
  } else {
    topLanguages.forEach((lang, index) => {
      const normalizedShare = lang.percentage / totalShownPct;
      const segWidth =
        index === topLanguages.length - 1
          ? Math.max(0, barX + barWidth - currentX)
          : Math.round(barWidth * normalizedShare);
      const color = LANGUAGE_COLORS[index % LANGUAGE_COLORS.length] ?? "#38bdf8";

      if (segWidth > 0) {
        barSegments.push(
          `<rect x="${currentX}" y="${barY}" width="${segWidth}" height="12" fill="${color}" />`
        );
        currentX += segWidth;
      }
    });
  }

  // Build legend items
  const legendItems = topLanguages.map((lang, index) => {
    const color = LANGUAGE_COLORS[index % LANGUAGE_COLORS.length] ?? "#38bdf8";
    const x = 80 + index * 250;
    const label =
      lang.name.length > 16 ? `${lang.name.slice(0, 14)}..` : lang.name;
    const pctText = `${lang.percentage.toFixed(1)}%`;

    return `
      <circle cx="${x + 7}" cy="462" r="6" fill="${color}" />
      <text x="${x + 22}" y="468" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="600" fill="#e2e8f0">${escapeXml(label)}</text>
      <text x="${x + 22}" y="492" font-family="Segoe UI, Arial, sans-serif" font-size="16" fill="#94a3b8">${escapeXml(pctText)}</text>
    `;
  });

  const fallbackLegend =
    topLanguages.length === 0
      ? `<text x="80" y="468" font-family="Segoe UI, Arial, sans-serif" font-size="19" fill="#94a3b8">No language breakdown reported yet</text>`
      : "";

  const summaryTextNodes = summaryLines
    .map(
      (line, index) =>
        `<tspan x="80" dy="${index === 0 ? 0 : 40}">${escapeXml(line)}</tspan>`
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0b1120" />
      <stop offset="55%" stop-color="#111827" />
      <stop offset="100%" stop-color="#1e293b" />
    </linearGradient>
    <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8" />
      <stop offset="100%" stop-color="#818cf8" />
    </linearGradient>
    <clipPath id="barClip">
      <rect x="${barX}" y="${barY}" width="${barWidth}" height="12" rx="6" />
    </clipPath>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#bg)" />
  <rect x="0" y="0" width="${width}" height="6" fill="url(#accent)" />
  <rect x="44" y="44" width="${width - 88}" height="${height - 88}" rx="24" fill="none" stroke="#334155" stroke-width="1.5" />

  <!-- Header badge -->
  <rect x="80" y="84" width="184" height="36" rx="18" fill="#1e293b" stroke="#38bdf8" stroke-opacity="0.5" stroke-width="1" />
  <text x="172" y="108" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="1.2" fill="#38bdf8">DEVVISTA</text>
  <text x="284" y="109" font-family="Segoe UI, Arial, sans-serif" font-size="20" fill="#94a3b8">${escapeXml(fullName)}</text>

  <!-- Project Name -->
  <text x="80" y="200" font-family="Segoe UI, Arial, sans-serif" font-size="56" font-weight="800" fill="#f8fafc">${escapeXml(title)}</text>

  <!-- Summary -->
  <text x="80" y="266" font-family="Segoe UI, Arial, sans-serif" font-size="26" font-weight="400" fill="#cbd5e1">${summaryTextNodes}</text>

  <!-- Language breakdown bar -->
  <text x="80" y="398" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="1.2" fill="#64748b">LANGUAGES</text>
  <g clip-path="url(#barClip)">
    ${barSegments.join("\n    ")}
  </g>
  ${legendItems.join("\n  ")}
  ${fallbackLegend}

  <!-- Divider -->
  <line x1="80" y1="518" x2="1120" y2="518" stroke="#334155" stroke-width="1" />

  <!-- Footer stats & link -->
  <text x="80" y="556" font-family="Segoe UI, Arial, sans-serif" font-size="21" font-weight="700" fill="#f8fafc">${escapeXml(String(input.commitCount))}</text>
  <text x="${80 + String(input.commitCount).length * 14 + 12}" y="556" font-family="Segoe UI, Arial, sans-serif" font-size="20" fill="#94a3b8">${input.commitCount === 1 ? "commit" : "commits"}</text>

  <text x="275" y="556" font-family="Segoe UI, Arial, sans-serif" font-size="21" font-weight="700" fill="#fbbf24">&#9733; ${escapeXml(String(input.stars))}</text>
  <text x="1120" y="556" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="19" fill="#38bdf8">${escapeXml(displayUrl)}</text>
</svg>`;
};

// Render a real PNG project showcase card and return its public /uploads URL
export const generateProjectCard = async (
  input: ProjectCardInput
): Promise<string> => {
  await mkdir(CARDS_DIR, { recursive: true });

  const svg = buildCardSvg(input);
  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: 1200,
    },
  });

  const pngData = resvg.render();
  const pngBuffer = pngData.asPng();

  const fileName = `${input.contentId}-${Date.now()}.png`;
  const filePath = path.join(CARDS_DIR, fileName);

  await writeFile(filePath, pngBuffer);

  return `/uploads/cards/${fileName}`;
};

// Safely remove a previously generated card or custom upload file under UPLOADS_ROOT
export const deleteStoredUpload = async (
  publicUrl: string | null | undefined
): Promise<void> => {
  if (!publicUrl || !publicUrl.startsWith("/uploads/")) {
    return;
  }

  const relativePath = publicUrl.slice("/uploads/".length);
  const resolvedPath = path.resolve(UPLOADS_ROOT, relativePath);

  if (!resolvedPath.startsWith(`${UPLOADS_ROOT}${path.sep}`)) {
    return;
  }

  try {
    await unlink(resolvedPath);
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (code !== "ENOENT") {
      console.error("Failed to remove stored upload:", error);
    }
  }
};
