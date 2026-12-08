import { database } from "@/infrastructure/database";
import { reportServerError } from "@/infrastructure/posthog";
import { readSessionState } from "@/infrastructure/session.server";
import { kindOf } from "@/infrastructure/attachment-rules";
import { readObject } from "@/infrastructure/r2.server";

const notFound = (): Response =>
    new Response("We couldn't find that file.", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
    });

/** RFC 5987 filename, so any name downloads under its own name without breaking headers. */
const dispositionFor = (name: string): string =>
    `inline; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`;

export const serveAttachment = async (
    request: Request,
    id: string,
): Promise<Response> => {
    const share = new URL(request.url).searchParams.get("share");

    try {
        const file = await database().attachment.findUnique({
            where: { id },
            select: {
                userId: true,
                name: true,
                mediaType: true,
                storageKey: true,
                turn: { select: { thread: { select: { shareSlug: true } } } },
            },
        });
        if (file === null) return notFound();

        const shared =
            share !== null && share.length > 0 && file.turn?.thread.shareSlug === share;

        if (!shared) {
            const session = await readSessionState(request.headers);
            if (session.status !== "signed-in" || session.user.id !== file.userId) {
                return notFound();
            }
        }

        const stored = await readObject(file.storageKey);
        const text = kindOf(file.mediaType) === "text";

        return new Response(stored.body, {
            status: 200,
            headers: {
                // Code and markup are only ever served as inert plain text.
                "Content-Type": text ? "text/plain; charset=utf-8" : file.mediaType,
                "Content-Disposition": dispositionFor(file.name),
                "Cache-Control": "private, max-age=300",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'none'; sandbox",
            },
        });
    } catch (error) {
        reportServerError(`[attachments] could not serve ${id}:`, error);
        return new Response("We couldn't load that file just now. Try again.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
    }
};
