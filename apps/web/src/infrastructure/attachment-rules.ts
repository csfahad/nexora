export type AttachmentKind = "image" | "pdf" | "text";

const IMAGE_TYPES: ReadonlySet<string> = new Set([
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
]);

const TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
    "txt",
    "md",
    "markdown",
    "csv",
    "tsv",
    "json",
    "jsonl",
    "yaml",
    "yml",
    "toml",
    "xml",
    "html",
    "css",
    "scss",
    "js",
    "jsx",
    "mjs",
    "cjs",
    "ts",
    "tsx",
    "py",
    "rb",
    "go",
    "rs",
    "java",
    "kt",
    "swift",
    "c",
    "h",
    "cpp",
    "hpp",
    "cs",
    "php",
    "sh",
    "sql",
    "prisma",
    "graphql",
    "vue",
    "svelte",
    "log",
]);

export const MAX_BYTES: Readonly<Record<AttachmentKind, number>> = {
    image: 5 * 1024 * 1024,
    pdf: 10 * 1024 * 1024,
    text: 512 * 1024,
};

export const MAX_NAME_LENGTH = 200;

/** The `accept` list for the file picker; the server still classifies every file itself. */
export const ACCEPT_ATTRIBUTE = [
    ...IMAGE_TYPES,
    "application/pdf",
    ...[...TEXT_EXTENSIONS].map((extension) => `.${extension}`),
].join(",");

const extensionOf = (name: string): string =>
    name.includes(".") ? (name.split(".").at(-1) ?? "").toLowerCase() : "";

export type Classified = Readonly<{ kind: AttachmentKind; mediaType: string }>;

export const classifyAttachment = (name: string, type: string): Classified | null => {
    const mediaType = type.trim().toLowerCase();

    if (IMAGE_TYPES.has(mediaType)) return { kind: "image", mediaType };
    if (mediaType === "application/pdf" || extensionOf(name) === "pdf") {
        return { kind: "pdf", mediaType: "application/pdf" };
    }
    if (TEXT_EXTENSIONS.has(extensionOf(name))) {
        return { kind: "text", mediaType: "text/plain" };
    }

    return null;
};

const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
};

/**
 * The extension a stored object is named with, so the bucket stays readable: the real
 * image or PDF type, or a text file's own extension (`notes.md` stays `.md`).
 */
export const storageExtension = (name: string, classified: Classified): string => {
    if (classified.kind === "image")
        return IMAGE_EXTENSIONS[classified.mediaType] ?? "img";
    if (classified.kind === "pdf") return "pdf";

    const extension = extensionOf(name);
    return TEXT_EXTENSIONS.has(extension) ? extension : "txt";
};

export const kindOf = (mediaType: string): AttachmentKind =>
    mediaType.startsWith("image/")
        ? "image"
        : mediaType === "application/pdf"
          ? "pdf"
          : "text";

const SIZE_UNITS = ["B", "KB", "MB"] as const;

export const formatBytes = (bytes: number): string => {
    const exponent = Math.min(
        SIZE_UNITS.length - 1,
        Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)),
    );
    const value = bytes / 1024 ** exponent;

    return `${exponent === 0 ? value : value.toFixed(value < 10 ? 1 : 0)} ${SIZE_UNITS[exponent]}`;
};

/** Why a file can't be attached, or `null` when it can. */
export const attachmentProblem = (
    name: string,
    type: string,
    size: number,
): string | null => {
    const classified = classifyAttachment(name, type);

    if (classified === null) {
        return "That file type isn't supported. Attach an image, a PDF, or a text or code file.";
    }
    if (size <= 0) return "That file is empty.";
    if (size > MAX_BYTES[classified.kind]) {
        return `${classified.kind === "image" ? "Images" : classified.kind === "pdf" ? "PDFs" : "Text files"} can be up to ${formatBytes(MAX_BYTES[classified.kind])}.`;
    }

    return null;
};
