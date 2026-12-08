import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/attachments/$id")({
    server: {
        handlers: {
            GET: async ({ request, params }) => {
                const { serveAttachment } =
                    await import("@/features/chat/serve-attachment.server");
                return serveAttachment(request, params.id);
            },
        },
    },
});
