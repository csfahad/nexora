import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { MAX_NAME_LENGTH } from "@/infrastructure/attachment-rules";

export const UPLOAD_FAILED = "That file didn't upload. Remove it and try again.";
export const UPLOAD_NEEDS_PLAN = "Files and photos are on paid plans.";
export const UPLOAD_SIGNED_OUT = "Sign in to attach files.";

const createUploadSchema = z.object({
    name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
    type: z.string().max(200),
    size: z.number().int().nonnegative(),
});

export type CreateUploadResult =
    | Readonly<{ status: "ready"; id: string; uploadUrl: string; mediaType: string }>
    | Readonly<{ status: "error"; message: string }>;

const signedInPaidUser = async (): Promise<string | CreateUploadResult> => {
    const [{ getRequest }, { readSessionState }, { readEntitlement }, { isPaidPlan }] =
        await Promise.all([
            import("@tanstack/react-start/server"),
            import("@/infrastructure/session.server"),
            import("@/infrastructure/entitlement.server"),
            import("@/infrastructure/plans"),
        ]);

    const session = await readSessionState(getRequest().headers);
    if (session.status !== "signed-in") {
        return { status: "error", message: UPLOAD_SIGNED_OUT };
    }

    const entitlement = await readEntitlement(session.user.id);
    if (!isPaidPlan(entitlement.plan)) {
        return { status: "error", message: UPLOAD_NEEDS_PLAN };
    }

    return session.user.id;
};

export const createAttachmentUpload = createServerFn({ method: "POST" })
    .validator(createUploadSchema)
    .handler(async ({ data }): Promise<CreateUploadResult> => {
        try {
            const user = await signedInPaidUser();
            if (typeof user !== "string") return user;

            const { createUpload } = await import("@/infrastructure/attachments.server");
            const ticket = await createUpload(user, data);

            return typeof ticket === "string"
                ? { status: "error", message: ticket }
                : { status: "ready", ...ticket };
        } catch (error) {
            const { reportServerError } = await import("@/infrastructure/posthog");
            reportServerError("[attachments] could not start an upload:", error);
            return { status: "error", message: UPLOAD_FAILED };
        }
    });

export const discardAttachmentUpload = createServerFn({ method: "POST" })
    .validator(z.object({ id: z.string().min(1).max(64) }))
    .handler(async ({ data }): Promise<void> => {
        try {
            const [{ getRequest }, { readSessionState }, { discardUpload }] =
                await Promise.all([
                    import("@tanstack/react-start/server"),
                    import("@/infrastructure/session.server"),
                    import("@/infrastructure/attachments.server"),
                ]);
            const session = await readSessionState(getRequest().headers);
            if (session.status !== "signed-in") return;

            await discardUpload(session.user.id, data.id);
        } catch (error) {
            // A file left behind is an unclaimed row, not a reader-facing failure.
            const { reportServerError } = await import("@/infrastructure/posthog");
            reportServerError("[attachments] could not discard an upload:", error);
        }
    });
