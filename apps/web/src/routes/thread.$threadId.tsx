import { useMemo, useState } from "react";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { IconShare } from "@tabler/icons-react";
import { Button, buttonClasses } from "@/components/ui/button";
import { LoaderErrorNotice } from "@/components/ui/retry-notice";
import { PromptComposer } from "@/features/arena/prompt-composer";
import { useArenaStream } from "@/features/chat/arena-stream";
import { THREAD_READ_FAILED, getThread } from "@/features/chat/get-thread";
import { LockedModels } from "@/features/chat/locked-models";
import { THREAD_NOT_FOUND } from "@/features/chat/start-turn";
import { ThreadScreen } from "@/features/chat/thread-screen";
import { ThreadWinRates } from "@/features/chat/thread-win-rates";
import { useEnsureThreadTitle } from "@/features/chat/use-ensure-thread-title";
import { useStartTurn } from "@/features/chat/use-start-turn";
import { VoteSlotProvider } from "@/features/chat/vote-slot";
import { ShareThreadDialog } from "@/features/shell/share-dialog";
import { useTopBarCrumbs, useTopBarTrailing } from "@/features/shell/shell-chrome";
import { VoteControl } from "@/features/voting/vote-control";
import type { ThreadView } from "@/features/chat/get-thread";
import { useChatState } from "@/features/chat/optimistic-turns";
import { useShellState } from "@/features/shell/optimistic-history";
import { RoutePending } from "@/features/shell/route-pending";
import { accessFrom } from "@/features/arena/composer-tools";
import { useAllowance } from "@/infrastructure/entitlement";
import type { ComposerSubmission } from "@/infrastructure/turn-options";

export const Route = createFileRoute("/thread/$threadId")({
    loader: async ({ params, context }) => {
        const seed = context.chat.takeSeed(params.threadId);
        if (seed) return { status: "found" as const, thread: seed };
        const result = await getThread({ data: { threadId: params.threadId } });

        if (result.status === "signed-out") {
            throw redirect({
                to: "/sign-in",
                search: { next: `/thread/${params.threadId}` },
            });
        }

        if (result.status === "found") context.chat.reconcile(result.thread);
        return result;
    },
    pendingComponent: RoutePending,
    component: ThreadRoute,
    errorComponent: () => <LoaderErrorNotice message={THREAD_READ_FAILED} />,
});

function ThreadRoute() {
    const result = Route.useLoaderData();

    if (result.status === "not-found") {
        return (
            <div
                role="alert"
                className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-4 py-16 text-center"
            >
                <p className="text-foreground text-pretty">{THREAD_NOT_FOUND}</p>

                <Link
                    to="/app"
                    className={buttonClasses({ variant: "outline", size: "sm" })}
                >
                    Start a new thread
                </Link>
            </div>
        );
    }

    if (result.status === "error") {
        return <LoaderErrorNotice message={result.message} />;
    }

    return <LoadedThread thread={result.thread} />;
}

function LoadedThread({ thread: savedThread }: { readonly thread: ThreadView }) {
    const { threadId } = Route.useParams();
    const { streaming, answering, stop } = useArenaStream();
    const { send, notice } = useStartTurn();
    const { chat, pending, saved } = useChatState();
    const { changes } = useShellState();
    const thread = useMemo(() => {
        const preview = chat.preview(savedThread);
        return { ...preview, title: changes.get(preview.id)?.title ?? preview.title };
    }, [chat, savedThread, pending, saved, changes]);
    const [sending, setSending] = useState(false);
    const [sharing, setSharing] = useState(false);
    const allowance = useAllowance();

    const trailing = useMemo(
        () => (
            <>
                <ThreadWinRates thread={thread} />

                <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Share this thread"
                    title="Share this thread"
                    onClick={() => setSharing(true)}
                >
                    <IconShare aria-hidden stroke={1.75} />
                </Button>
            </>
        ),
        [thread],
    );

    useEnsureThreadTitle(threadId, thread.turns.length);
    useTopBarCrumbs(["Thread", thread.title]);
    useTopBarTrailing(trailing);

    const locked = thread.turns[0]?.responses ?? [];

    const submit = async (
        prompt: string,
        options: ComposerSubmission,
    ): Promise<boolean> => {
        setSending(true);

        try {
            return (
                (await send(
                    {
                        prompt,
                        modelIds: [...thread.modelIds],
                        threadId,
                        webSearch: options.webSearch,
                        reasoningEffort: options.reasoningEffort,
                        attachmentIds: [...options.attachmentIds],
                    },
                    thread,
                    undefined,
                    options.files,
                )) !== null
            );
        } finally {
            setSending(false);
        }
    };

    return (
        <VoteSlotProvider control={VoteControl}>
            <ThreadScreen
                thread={thread}
                composer={
                    <div className="flex flex-col gap-2">
                        {notice !== null && (
                            <p
                                role="alert"
                                className="text-foreground text-pretty text-center text-sm"
                            >
                                {notice}
                            </p>
                        )}

                        <PromptComposer
                            onSubmit={submit}
                            busy={sending || pending !== null || streaming}
                            draftKey={threadId}
                            access={accessFrom(allowance)}
                            imageBlind={
                                thread.capabilities === undefined
                                    ? []
                                    : locked
                                          .filter(
                                              (row) =>
                                                  thread.capabilities?.[row.modelId]
                                                      ?.acceptsImages !== true,
                                          )
                                          .map((row) => row.modelName)
                            }
                            reach={
                                thread.capabilities === undefined
                                    ? null
                                    : {
                                          reasoning: thread.modelIds.filter(
                                              (id) =>
                                                  thread.capabilities?.[id]?.reasons ===
                                                  true,
                                          ).length,
                                          total: thread.modelIds.length,
                                      }
                            }
                            onStop={streaming ? stop : undefined}
                            controls={
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <LockedModels models={locked} />

                                    {answering > 0 && (
                                        <span
                                            role="status"
                                            className="label-meta min-w-0 truncate"
                                        >
                                            {answering} of {locked.length} answering
                                        </span>
                                    )}
                                </div>
                            }
                        />
                    </div>
                }
            />

            <ShareThreadDialog
                threadId={threadId}
                title={thread.title}
                open={sharing}
                onOpenChange={setSharing}
            />
        </VoteSlotProvider>
    );
}
