import type { FilePart, ImagePart, TextPart } from "ai";
import { database } from "@/infrastructure/database";
import {
    MAX_BYTES,
    attachmentProblem,
    classifyAttachment,
    storageExtension,
    kindOf,
} from "@/infrastructure/attachment-rules";
import {
    deleteObject,
    presignUpload,
    readObject,
    storedSize,
} from "@/infrastructure/r2.server";

export type UploadTicket = Readonly<{ id: string; uploadUrl: string; mediaType: string }>;

export type StoredAttachment = Readonly<{
    name: string;
    mediaType: string;
    storageKey: string;
}>;

export const createUpload = async (
    userId: string,
    file: Readonly<{ name: string; type: string; size: number }>,
): Promise<UploadTicket | string> => {
    const problem = attachmentProblem(file.name, file.type, file.size);
    const classified = classifyAttachment(file.name, file.type);
    if (problem !== null || classified === null)
        return problem ?? "That file isn't supported.";

    const storageKey = `uploads/${userId}/${crypto.randomUUID()}.${storageExtension(file.name, classified)}`;
    const row = await database().attachment.create({
        data: {
            userId,
            name: file.name,
            mediaType: classified.mediaType,
            sizeBytes: file.size,
            storageKey,
        },
        select: { id: true },
    });

    return {
        id: row.id,
        uploadUrl: await presignUpload(storageKey, classified.mediaType),
        mediaType: classified.mediaType,
    };
};

/** Removes an upload the reader took back before sending. A claimed file is never removed. */
export const discardUpload = async (userId: string, id: string): Promise<void> => {
    const row = await database().attachment.findFirst({
        where: { id, userId, turnId: null },
        select: { id: true, storageKey: true },
    });
    if (row === null) return;

    await database().attachment.delete({ where: { id: row.id } });
    await deleteObject(row.storageKey);
};

/**
 * True when every file really reached storage at the size it declared, so a prompt never
 * claims a file the models would fail to read.
 */
export const uploadsArrived = async (
    rows: readonly Readonly<{
        storageKey: string;
        sizeBytes: number;
        mediaType: string;
    }>[],
): Promise<boolean> => {
    const sizes = await Promise.all(rows.map((row) => storedSize(row.storageKey)));

    return rows.every((row, index) => {
        const size = sizes.at(index) ?? null;
        return (
            size !== null &&
            size === row.sizeBytes &&
            size <= MAX_BYTES[kindOf(row.mediaType)]
        );
    });
};

export type AttachmentPart = TextPart | ImagePart | FilePart;

const escapeName = (name: string): string => name.replace(/["<>]/g, "");

/** Turns stored files into message parts: images and PDFs as data, text inline. */
export const attachmentParts = async (
    files: readonly StoredAttachment[],
): Promise<readonly AttachmentPart[]> =>
    Promise.all(
        files.map(async (file): Promise<AttachmentPart> => {
            const response = await readObject(file.storageKey);
            const kind = kindOf(file.mediaType);

            if (kind === "text") {
                return {
                    type: "text",
                    text: `<file name="${escapeName(file.name)}">\n${await response.text()}\n</file>`,
                };
            }

            const bytes = new Uint8Array(await response.arrayBuffer());

            return kind === "image"
                ? { type: "image", image: bytes, mediaType: file.mediaType }
                : {
                      type: "file",
                      data: bytes,
                      mediaType: file.mediaType,
                      filename: file.name,
                  };
        }),
    );
