import { AwsClient } from "aws4fetch";
import { serverEnv } from "@/infrastructure/env";

const UPLOAD_URL_TTL_SECONDS = 10 * 60;

let cached: Readonly<{ client: AwsClient; base: string }> | undefined;

const r2 = (): Readonly<{ client: AwsClient; base: string }> => {
    if (cached) return cached;

    const env = serverEnv();
    cached = {
        client: new AwsClient({
            accessKeyId: env.R2_ACCESS_KEY_ID,
            secretAccessKey: env.R2_SECRET_ACCESS_KEY,
            service: "s3",
            region: "auto",
        }),
        base: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}`,
    };

    return cached;
};

const objectUrl = (key: string): string =>
    `${r2().base}/${key.split("/").map(encodeURIComponent).join("/")}`;

/** A short-lived URL the browser PUTs one file to, so uploads never pass through Vercel. */
export const presignUpload = async (
    key: string,
    contentType: string,
): Promise<string> => {
    const url = new URL(objectUrl(key));
    url.searchParams.set("X-Amz-Expires", String(UPLOAD_URL_TTL_SECONDS));

    const signed = await r2().client.sign(
        new Request(url, { method: "PUT", headers: { "Content-Type": contentType } }),
        { aws: { signQuery: true, allHeaders: true } },
    );

    return signed.url;
};

/** The object's size, or `null` when it was never uploaded. */
export const storedSize = async (key: string): Promise<number | null> => {
    const response = await r2().client.fetch(objectUrl(key), { method: "HEAD" });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`R2 HEAD responded ${response.status}`);

    const length = Number(response.headers.get("content-length"));
    return Number.isFinite(length) ? length : null;
};

export const readObject = async (key: string): Promise<Response> => {
    const response = await r2().client.fetch(objectUrl(key));
    if (!response.ok) throw new Error(`R2 GET responded ${response.status}`);
    return response;
};

export const deleteObject = async (key: string): Promise<void> => {
    const response = await r2().client.fetch(objectUrl(key), { method: "DELETE" });
    if (!response.ok && response.status !== 404) {
        throw new Error(`R2 DELETE responded ${response.status}`);
    }
};
