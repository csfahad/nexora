import { useEffect, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode } from "react";
import { IconArrowUp, IconPlayerStopFilled } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { ComposerFrame } from "@/components/ui/composer-frame";
import type { ReasoningEffort } from "@/generated/prisma/enums";
import type { ComposerSubmission } from "@/infrastructure/turn-options";
import {
    clearSubmittedDraft,
    draftStorageKey,
    subscribeToDraftReset,
    restoreSubmittedDraft,
} from "@/infrastructure/composer-draft";
import {
    AttachButton,
    ComposerToolsProvider,
    EffortMenu,
    WebSearchToggle,
} from "./composer-tools";
import { AttachmentTray } from "./attachment-tray";
import { useAttachments } from "./use-attachments";
import type { ComposerAccess, ReasoningReach } from "./composer-tools";

const MAX_HEIGHT_PX = 180;

export const PromptComposer = ({
    onSubmit,
    controls,
    busy = false,
    disabled = false,
    draftKey = "arena",
    onStop,
    suggestion,
    showSendLabel = false,
    animateBorder = false,
    access,
    reach,
    imageBlind = [],
}: {
    readonly onSubmit: (
        prompt: string,
        options: ComposerSubmission,
    ) => boolean | Promise<boolean>;
    readonly controls?: ReactNode;
    readonly busy?: boolean;
    readonly disabled?: boolean;
    readonly draftKey?: string;
    readonly onStop?: () => void;
    readonly suggestion?: Readonly<{ text: string; id: number }>;
    readonly showSendLabel?: boolean;
    readonly animateBorder?: boolean;
    readonly access: ComposerAccess;
    readonly reach: ReasoningReach | null;
    /** Names of lineup models that cannot read images. */
    readonly imageBlind?: readonly string[];
}) => {
    const [draft, setDraft] = useState("");
    const [webSearch, setWebSearch] = useState(false);
    const [effort, setEffort] = useState<ReasoningEffort | null>(null);
    const searchSpent = access.searchesLeft !== null && access.searchesLeft <= 0;
    const attachments = useAttachments();
    const [dragging, setDragging] = useState(false);
    const uploading = attachments.items.some((item) => item.status === "uploading");
    const failedUpload = attachments.items.some((item) => item.status === "error");
    const blindToImages =
        imageBlind.length > 0 && attachments.items.some((item) => item.kind === "image");
    const attachmentNotice = blindToImages
        ? `${imageBlind.join(" and ")} can't read images. Remove the image or pick models that can.`
        : failedUpload
          ? "Remove the files that didn't upload to send."
          : attachments.notice;
    const takeFiles = (files: readonly File[]) => {
        if (access.paid && files.length > 0) attachments.add(files);
    };
    const [restoredKey, setRestoredKey] = useState<string | null>(null);
    const [submissionPending, setSubmissionPending] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const submitting = useRef(false);
    const storageKey = draftStorageKey(draftKey);
    useEffect(() => subscribeToDraftReset(draftKey, () => setDraft("")), [draftKey]);
    useEffect(() => {
        try {
            setDraft(window.sessionStorage.getItem(storageKey) ?? "");
        } catch {
            setDraft("");
        }
        setRestoredKey(storageKey);
    }, [storageKey]);
    useEffect(() => {
        if (restoredKey !== storageKey) return;
        try {
            if (draft.length === 0) window.sessionStorage.removeItem(storageKey);
            else window.sessionStorage.setItem(storageKey, draft);
        } catch {}
    }, [draft, storageKey, restoredKey]);
    useEffect(() => {
        if (!suggestion) return;
        setDraft(suggestion.text);
        textareaRef.current?.focus();
    }, [suggestion]);
    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
    }, [draft, showSendLabel]);
    const trimmed = draft.trim();
    const canSubmit =
        trimmed.length > 0 &&
        !busy &&
        !disabled &&
        !uploading &&
        !failedUpload &&
        !blindToImages;
    const submit = async () => {
        if (!canSubmit || submitting.current) return;
        submitting.current = true;
        setSubmissionPending(true);
        clearSubmittedDraft(draftKey, trimmed);
        setDraft("");
        try {
            const files = access.paid
                ? attachments.items.flatMap((item) =>
                      item.status === "ready" && item.id !== null
                          ? [
                                {
                                    id: item.id,
                                    name: item.name,
                                    mediaType: item.mediaType,
                                    sizeBytes: item.sizeBytes,
                                },
                            ]
                          : [],
                  )
                : [];
            const options: ComposerSubmission = {
                webSearch: webSearch && !searchSpent,
                reasoningEffort: access.paid ? effort : null,
                attachmentIds: files.map((file) => file.id),
                files,
            };
            const sent = await onSubmit(trimmed, options);
            if (sent) attachments.clear();
            if (!sent) {
                restoreSubmittedDraft(draftKey, trimmed);
                setDraft((current) => (current.length === 0 ? trimmed : current));
            }
        } catch (error) {
            restoreSubmittedDraft(draftKey, trimmed);
            setDraft((current) => (current.length === 0 ? trimmed : current));
        } finally {
            submitting.current = false;
            setSubmissionPending(false);
        }
    };
    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void submit();
        }
    };
    const filesFrom = (list: FileList | null): readonly File[] => [...(list ?? [])];
    const handleDrop = (event: DragEvent<HTMLDivElement>) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(false);
        takeFiles(filesFrom(event.dataTransfer.files));
    };
    const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
        const files = filesFrom(event.clipboardData.files);
        if (!access.paid || files.length === 0) return;
        event.preventDefault();
        takeFiles(files);
    };
    return (
        <ComposerFrame animated={animateBorder}>
            <div
                className={
                    showSendLabel
                        ? "prompt-composer"
                        : "prompt-composer prompt-composer--follow-up"
                }
                data-dragging={(dragging && access.paid) || undefined}
                onDragOver={(event) => {
                    if (!access.paid || !event.dataTransfer.types.includes("Files"))
                        return;
                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={(event) => {
                    const next = event.relatedTarget;
                    if (!(next instanceof Node) || !event.currentTarget.contains(next))
                        setDragging(false);
                }}
                onDrop={handleDrop}
            >
                <AttachmentTray
                    items={attachments.items}
                    notice={attachmentNotice}
                    onRemove={attachments.remove}
                />
                <label htmlFor="arena-prompt" className="sr-only">
                    Prompt
                </label>
                <textarea
                    id="arena-prompt"
                    name="prompt"
                    autoComplete="off"
                    ref={textareaRef}
                    value={draft}
                    readOnly={submissionPending}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={handleKeyDown}
                    onPaste={handlePaste}
                    rows={showSendLabel ? 2 : 1}
                    placeholder={
                        showSendLabel
                            ? "What would you like to compare?"
                            : "Ask a follow-up…"
                    }
                    aria-describedby="composer-keyboard-hint"
                />
                <div className="composer-toolbar">
                    <ComposerToolsProvider>
                        <div className="composer-controls">
                            {controls}
                            <div
                                role="group"
                                aria-label="Prompt tools"
                                className="composer-tools"
                            >
                                <EffortMenu
                                    effort={access.paid ? effort : null}
                                    access={access}
                                    reach={reach}
                                    onChange={setEffort}
                                />
                                <WebSearchToggle
                                    on={webSearch && !searchSpent}
                                    access={access}
                                    onChange={setWebSearch}
                                />
                                <AttachButton
                                    access={access}
                                    count={attachments.items.length}
                                    onFiles={takeFiles}
                                />
                            </div>
                        </div>
                    </ComposerToolsProvider>
                    <span id="composer-keyboard-hint" className="composer-hint">
                        Enter to send · Shift + Enter for a new line
                    </span>
                    {onStop === undefined ? (
                        <Button
                            variant="primary"
                            size={showSendLabel ? "md" : "icon"}
                            className={showSendLabel ? "composer-send" : undefined}
                            onClick={() => void submit()}
                            disabled={!canSubmit}
                            loading={busy}
                            aria-label={showSendLabel ? "Compare models" : "Send prompt"}
                        >
                            {showSendLabel && <span>Compare</span>}
                            <IconArrowUp aria-hidden stroke={2} />
                        </Button>
                    ) : (
                        <Button
                            variant="outline"
                            size="icon"
                            onClick={onStop}
                            aria-label="Stop answering"
                            className="[&>svg]:size-3.5"
                        >
                            <IconPlayerStopFilled aria-hidden />
                        </Button>
                    )}
                </div>
            </div>
        </ComposerFrame>
    );
};
