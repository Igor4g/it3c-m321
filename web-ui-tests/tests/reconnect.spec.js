import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const roomId = "11111111-1111-4111-8111-111111111111";

/** Liefert bekannte Nachrichten über den echten HTTP-Endpunkt aus. */
async function send(request) {
    const senderId = "reconnect-test";
    const senderName = "Test";
    const content = randomUUID();
    const response = await request.post("/api/messages", {
        data: { roomId, senderId, senderName, content }
    });
    expect(response.status()).toBe(202);
    const accepted = await response.json();
    return { ...accepted, roomId, senderId, senderName, content };
}

/** Startet eine neue Browserverbindung ohne vorherige Ereignis-ID. */
async function join(page) {
    await page.goto("/");
    await page.getByLabel("Dein Name").fill("Lea");
    await page.getByRole("button", { name: "Raum betreten" }).click();
}

// Nach dem Schliessen des ersten Streams überlappt die Nachlieferung mit dem Verlauf.
test("vereint nach der Wiederverbindung Verlauf und Live-Ereignisse ohne Duplikate", async ({ page, request }) => {
    const first = await send(request);
    const restartGate = Promise.withResolvers();
    let connectionCount = 0;
    let missed;
    await page.route("**/api/stream?*", async route => {
        connectionCount += 1;
        if (connectionCount === 1) {
            await route.fulfill({
                contentType: "text/event-stream",
                body: `retry: 250\nid: ${first.id}\ndata: ${JSON.stringify(first)}\n\n`
            });
            return;
        }
        if (connectionCount === 2) {
            await restartGate.promise;
            await route.fulfill({
                contentType: "text/event-stream",
                body: `retry: 250\nid: ${missed.id}\ndata: ${JSON.stringify(missed)}\n\n`
            });
            return;
        }
        await route.continue();
    });

    await join(page);
    const status = page.locator("#connection-status");
    try {
        await expect(page.getByText(first.content, { exact: true })).toBeVisible();
        await expect(status).toContainText("Verbindung unterbrochen");
        await expect.poll(() => connectionCount).toBe(2);
        missed = await send(request);
    } finally {
        restartGate.resolve();
    }

    await expect.poll(() => connectionCount).toBe(3);
    await expect(status).toHaveText("Verbunden");
    await expect(page.locator("#history-status")).toHaveText("");
    const next = await send(request);
    for (const message of [first, missed, next]) {
        const shown = page.getByText(message.content, { exact: true });
        await expect(shown).toBeVisible();
        await expect(shown).toHaveCount(1);
    }
});

// Ein 502 kann EventSource endgültig schliessen, auch wenn die erste ID noch fehlt.
test("verbindet sich nach einem Proxyfehler ohne Ereignis-ID erneut", async ({ page, request }) => {
    let connectionCount = 0;
    await page.route("**/api/stream?*", async route => {
        connectionCount += 1;
        if (connectionCount === 1) {
            await route.fulfill({ status: 502, body: "Bad Gateway" });
            return;
        }
        await route.continue();
    });
    await join(page);
    const status = page.locator("#connection-status");
    await expect(status).toContainText("Verbindung unterbrochen");
    const missed = await send(request);
    await expect(status).toHaveText("Verbunden");
    await expect(page.getByText(missed.content, { exact: true })).toHaveCount(1);
    expect(connectionCount).toBe(2);
});

// Ein Wechsel während der Wartezeit darf keinen alten Stream erneut starten.
test("verwirft beim Raumwechsel den alten Wiederverbindungsversuch", async ({ page }) => {
    let roomAAttempts = 0;
    await page.route("**/api/stream?*", async route => {
        const request = route.request();
        const url = request.url();
        if (url.includes(roomId)) {
            roomAAttempts += 1;
            await route.fulfill({ status: 502, body: "Bad Gateway" });
            return;
        }
        await route.continue();
    });
    await join(page);
    const status = page.locator("#connection-status");
    await expect(status).toContainText("Verbindung unterbrochen");
    await page.getByRole("button", { name: "Raum wechseln" }).click();
    await page.getByLabel("Raum", { exact: true }).selectOption({ label: "Raum B" });
    await page.getByRole("button", { name: "Raum betreten" }).click();
    await expect(status).toHaveText("Verbunden");
    // Die Wartezeit des alten Versuchs muss zum Prüfzeitpunkt sicher verstrichen sein.
    await page.waitForTimeout(1200);
    expect(roomAAttempts).toBe(1);
});

// Ein kurzer DB-Ausfall darf weder die Nachlieferung noch die Leseposition verlieren.
test("lädt den Verlauf nach 503 erneut und behält die Leseposition", async ({ page }) => {
    const reconnectGate = Promise.withResolvers();
    const history = [];
    for (let index = 0; index < 30; index += 1) {
        history.push({
            id: randomUUID(), roomId, senderId: "reader-test", senderName: "Test",
            content: `Frühere Nachricht ${index}`, sentAt: "2026-12-18T08:00:00Z"
        });
    }
    const missed = {
        ...history[0], id: randomUUID(), content: randomUUID(), sentAt: "2026-12-18T08:01:00Z"
    };
    let connectionCount = 0;
    await page.route("**/api/stream?*", async route => {
        connectionCount += 1;
        if (connectionCount === 1) {
            await route.fulfill({ contentType: "text/event-stream", body: "retry: 250\n: connected\n\n" });
            return;
        }
        await reconnectGate.promise;
        await route.continue();
    });
    let historyAttempts = 0;
    await page.route("**/api/messages?*", async route => {
        historyAttempts += 1;
        if (historyAttempts === 2) {
            await route.fulfill({ status: 503, json: {} });
            return;
        }
        const messages = historyAttempts === 1 ? history : [...history, missed];
        await route.fulfill({ json: messages });
    });

    await join(page);
    const list = page.locator("#message-list");
    try {
        await expect(page.getByText(history[0].content, { exact: true })).toBeVisible();
        // Der Lesetest beginnt deutlich oberhalb des Listenendes.
        await list.evaluate(element => { element.scrollTop = 40; });
        await expect.poll(() => list.evaluate(element => element.scrollTop)).toBe(40);
    } finally {
        reconnectGate.resolve();
    }
    await expect(page.locator("#history-status")).toContainText("Neuer Versuch");
    await expect(page.getByText(missed.content, { exact: true })).toHaveCount(1);
    await expect.poll(() => list.evaluate(element => element.scrollTop)).toBe(40);
    expect(historyAttempts).toBe(3);
});
