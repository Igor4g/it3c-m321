import { setTimeout as delay } from "node:timers/promises";

const testRoom = "11111111-1111-4111-8111-111111111111";

/** Wartet nach dem Docker-Start auf den echten SQL-Leseweg und den SSE-Consumer. */
export default async function waitForGateway(config) {
    const baseUrl = config.projects[0].use.baseURL;
    for (let attempt = 0; attempt < 45; attempt += 1) {
        try {
            const history = await fetch(`${baseUrl}/api/messages?roomId=${testRoom}`, {
                signal: AbortSignal.timeout(500)
            });
            await history.body.cancel();
            if (history.ok) {
                const stream = await fetch(`${baseUrl}/api/stream?roomId=${testRoom}`, {
                    signal: AbortSignal.timeout(500)
                });
                await stream.body.cancel();
                if (stream.ok) {
                    return;
                }
            }
        } catch {
            // Die Dienste können beim ersten Start kurzzeitig noch nicht antworten.
        }
        await delay(1000);
    }
    throw new Error("Gateway, Verlauf oder SSE wurden nicht rechtzeitig bereit.");
}
