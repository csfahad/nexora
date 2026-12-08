import { IconFileText, IconFileTypePdf } from "@tabler/icons-react";
import { formatBytes, kindOf } from "@/infrastructure/attachment-rules";
import type { ThreadAttachment } from "./get-thread";

export const attachmentUrl = (id: string, shareSlug?: string): string =>
    shareSlug === undefined
        ? `/api/attachments/${encodeURIComponent(id)}`
        : `/api/attachments/${encodeURIComponent(id)}?share=${encodeURIComponent(shareSlug)}`;

export const TurnAttachments = ({
    attachments,
    shareSlug,
}: {
    readonly attachments: readonly ThreadAttachment[];
    readonly shareSlug?: string;
}) => {
    if (attachments.length === 0) return null;

    return (
        <ul className="turn-attachments" aria-label="Files sent with this prompt">
            {attachments.map((file) => {
                const kind = kindOf(file.mediaType);
                const href = attachmentUrl(file.id, shareSlug);

                return (
                    <li key={file.id}>
                        <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            className="turn-attachment transition-state"
                            data-kind={kind}
                        >
                            {kind === "image" ? (
                                <img
                                    src={href}
                                    alt={file.name}
                                    loading="lazy"
                                    className="turn-attachment-image"
                                />
                            ) : (
                                <>
                                    <span className="attachment-mark" data-kind={kind}>
                                        {kind === "pdf" ? (
                                            <IconFileTypePdf aria-hidden stroke={1.5} />
                                        ) : (
                                            <IconFileText aria-hidden stroke={1.5} />
                                        )}
                                    </span>
                                    <span className="attachment-text">
                                        <span className="attachment-name">
                                            {file.name}
                                        </span>
                                        <span className="attachment-status numeric">
                                            {formatBytes(file.sizeBytes)}
                                        </span>
                                    </span>
                                </>
                            )}
                        </a>
                    </li>
                );
            })}
        </ul>
    );
};
