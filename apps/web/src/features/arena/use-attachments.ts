import { useCallback, useEffect, useRef, useState } from "react";
import { attachmentProblem, classifyAttachment } from "@/infrastructure/attachment-rules";
import type { AttachmentKind } from "@/infrastructure/attachment-rules";
import { MAX_ATTACHMENTS } from "@/infrastructure/turn-options";
import {
    UPLOAD_FAILED,
    createAttachmentUpload,
    discardAttachmentUpload,
} from "./upload-attachment";

export type DraftAttachment = Readonly<{
    localId: string;
    name: string;
    sizeBytes: number;
    kind: AttachmentKind;
    mediaType: string;
    previewUrl: string | null;
    status: "uploading" | "ready" | "error";
    progress: number;
    id: string | null;
    message: string | null;
}>;

const TOO_MANY = `You can attach up to ${MAX_ATTACHMENTS} files to one prompt.`;

/** PUTs a file to its signed URL, reporting progress; resolves false on any failure. */
const putFile = (
    file: File,
    url: string,
    mediaType: string,
    onProgress: (fraction: number) => void,
    register: (request: XMLHttpRequest) => void,
): Promise<boolean> =>
    new Promise((resolve) => {
        const request = new XMLHttpRequest();
        register(request);
        request.open("PUT", url);
        request.setRequestHeader("Content-Type", mediaType);
        request.upload.onprogress = (event) => {
            if (event.lengthComputable) onProgress(event.loaded / event.total);
        };
        request.onload = () => resolve(request.status >= 200 && request.status < 300);
        request.onerror = () => resolve(false);
        request.onabort = () => resolve(false);
        request.send(file);
    });

export const useAttachments = () => {
    const [items, setItems] = useState<readonly DraftAttachment[]>([]);
    const [notice, setNotice] = useState<string | null>(null);
    const requests = useRef(new Map<string, XMLHttpRequest>());
    const latest = useRef(items);
    latest.current = items;

    const patch = useCallback(
        (localId: string, change: Partial<DraftAttachment>) =>
            setItems((current) =>
                current.map((item) =>
                    item.localId === localId ? { ...item, ...change } : item,
                ),
            ),
        [],
    );

    const upload = useCallback(
        async (file: File, draft: DraftAttachment) => {
            const ticket = await createAttachmentUpload({
                data: { name: file.name, type: file.type, size: file.size },
            }).catch(() => null);

            if (!latest.current.some((item) => item.localId === draft.localId)) {
                if (ticket?.status === "ready") {
                    void discardAttachmentUpload({ data: { id: ticket.id } });
                }
                return;
            }

            if (ticket === null || ticket.status === "error") {
                patch(draft.localId, {
                    status: "error",
                    message: ticket?.message ?? UPLOAD_FAILED,
                });
                return;
            }

            patch(draft.localId, { id: ticket.id });

            const sent = await putFile(
                file,
                ticket.uploadUrl,
                ticket.mediaType,
                (progress) => patch(draft.localId, { progress }),
                (request) => requests.current.set(draft.localId, request),
            );
            requests.current.delete(draft.localId);

            patch(
                draft.localId,
                sent
                    ? { status: "ready", progress: 1 }
                    : { status: "error", message: UPLOAD_FAILED },
            );
        },
        [patch],
    );

    const add = useCallback(
        (files: readonly File[]) => {
            setNotice(null);
            const room = MAX_ATTACHMENTS - latest.current.length;
            const accepted = files.slice(0, Math.max(room, 0));

            if (files.length > accepted.length) setNotice(TOO_MANY);

            const drafts = accepted.flatMap(
                (file): readonly [File, DraftAttachment][] => {
                    const problem = attachmentProblem(file.name, file.type, file.size);
                    const classified = classifyAttachment(file.name, file.type);

                    if (problem !== null || classified === null) {
                        setNotice(
                            `${file.name}: ${problem ?? "That file isn't supported."}`,
                        );
                        return [];
                    }

                    return [
                        [
                            file,
                            {
                                localId: crypto.randomUUID(),
                                name: file.name,
                                sizeBytes: file.size,
                                kind: classified.kind,
                                mediaType: classified.mediaType,
                                previewUrl:
                                    classified.kind === "image"
                                        ? URL.createObjectURL(file)
                                        : null,
                                status: "uploading",
                                progress: 0,
                                id: null,
                                message: null,
                            },
                        ],
                    ];
                },
            );

            if (drafts.length === 0) return;

            setItems((current) => [...current, ...drafts.map(([, draft]) => draft)]);
            drafts.forEach(([file, draft]) => void upload(file, draft));
        },
        [upload],
    );

    const remove = useCallback((localId: string) => {
        const item = latest.current.find((entry) => entry.localId === localId);
        if (item === undefined) return;

        requests.current.get(localId)?.abort();
        requests.current.delete(localId);
        if (item.previewUrl !== null) URL.revokeObjectURL(item.previewUrl);
        if (item.id !== null) void discardAttachmentUpload({ data: { id: item.id } });

        setItems((current) => current.filter((entry) => entry.localId !== localId));
        setNotice(null);
    }, []);

    /** After a successful send: the server now owns these files, so nothing is discarded. */
    const clear = useCallback(() => {
        latest.current.forEach((item) => {
            if (item.previewUrl !== null) URL.revokeObjectURL(item.previewUrl);
        });
        setItems([]);
        setNotice(null);
    }, []);

    useEffect(
        () => () => {
            requests.current.forEach((request) => request.abort());
            latest.current.forEach((item) => {
                if (item.previewUrl !== null) URL.revokeObjectURL(item.previewUrl);
            });
        },
        [],
    );

    return { items, notice, add, remove, clear };
};
