import {
    IconAlertTriangle,
    IconFileText,
    IconFileTypePdf,
    IconX,
} from "@tabler/icons-react";
import { formatBytes } from "@/infrastructure/attachment-rules";
import type { DraftAttachment } from "./use-attachments";

const FileMark = ({ item }: { readonly item: DraftAttachment }) =>
    item.previewUrl === null ? (
        <span className="attachment-mark" data-kind={item.kind}>
            {item.kind === "pdf" ? (
                <IconFileTypePdf aria-hidden stroke={1.5} />
            ) : (
                <IconFileText aria-hidden stroke={1.5} />
            )}
        </span>
    ) : (
        <img src={item.previewUrl} alt="" className="attachment-thumb" />
    );

const statusLine = (item: DraftAttachment): string =>
    item.status === "error"
        ? (item.message ?? "Upload failed")
        : item.status === "uploading"
          ? item.progress >= 1
              ? "Finishing…"
              : `Uploading ${Math.round(item.progress * 100)}%`
          : formatBytes(item.sizeBytes);

/** Files waiting to go with the next prompt, above the text they belong to. */
export const AttachmentTray = ({
    items,
    notice,
    onRemove,
}: {
    readonly items: readonly DraftAttachment[];
    readonly notice: string | null;
    readonly onRemove: (localId: string) => void;
}) => {
    if (items.length === 0 && notice === null) return null;

    return (
        <div className="attachment-tray">
            {items.length > 0 && (
                <ul aria-label="Attached files" className="attachment-list">
                    {items.map((item) => (
                        <li
                            key={item.localId}
                            className="attachment-chip"
                            data-status={item.status}
                        >
                            <FileMark item={item} />
                            <span className="attachment-text">
                                <span className="attachment-name" title={item.name}>
                                    {item.name}
                                </span>
                                <span
                                    className="attachment-status numeric"
                                    aria-live="polite"
                                >
                                    {item.status === "error" && (
                                        <IconAlertTriangle aria-hidden stroke={1.75} />
                                    )}
                                    {statusLine(item)}
                                </span>
                            </span>
                            {item.status === "uploading" && (
                                <span
                                    aria-hidden
                                    className="attachment-progress"
                                    style={{
                                        transform: `scaleX(${Math.max(item.progress, 0.04)})`,
                                    }}
                                />
                            )}
                            <button
                                type="button"
                                className="attachment-remove transition-state"
                                aria-label={`Remove ${item.name}`}
                                onClick={() => onRemove(item.localId)}
                            >
                                <IconX aria-hidden stroke={2} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {notice !== null && (
                <p role="alert" className="attachment-notice">
                    <IconAlertTriangle aria-hidden stroke={1.75} />
                    {notice}
                </p>
            )}
        </div>
    );
};
