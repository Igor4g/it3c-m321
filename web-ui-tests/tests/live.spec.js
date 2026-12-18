import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const roomA = "11111111-1111-4111-8111-111111111111";
const roomB = "22222222-2222-4222-8222-222222222222";

/** Sendet einen eindeutigen Testbeitrag über denselben Gateway wie die Browser. */
async function send(request, roomId, text) {
    const response = await request.post("/api/messages", {
        data: { roomId, senderId: "test-live", senderName: "Test", content: text }
    });
    expect(response.status()).toBe(202);
}

/** Wählt den Raum über das Formular, auch nach einem Wechsel ohne Neuladen. */
async function join(page, room, label) {
    await page.getByLabel("Dein Name").fill("Lea");
    await page.getByLabel("Raum", { exact: true }).selectOption(room);
    await page.getByRole("button", { name: "Raum betreten" }).click();
    await expect(page.getByRole("heading", { name: label })).toBeVisible();
}

// Der Stream ist bereits offen, während der Verlaufsabruf noch wartet.
test("empfängt während einer langsamen Historie und zeigt jede ID nur einmal", async ({ page, request }) => {
    const historyGate = Promise.withResolvers();
    await page.route("**/api/messages?*", async route => {
        await historyGate.promise;
        const response = await route.fetch();
        await route.fulfill({ response });
    });
    await page.goto("/");
    await join(page, roomA, "Raum A");

    const first = randomUUID();
    const second = randomUUID();
    try {
        await expect(page.getByRole("status")).toHaveText("Verlauf wird geladen …");
        await send(request, roomA, first);
        await send(request, roomA, second);
        await expect(page.getByText(first, { exact: true })).toBeVisible({ timeout: 2000 });
        await expect(page.getByText(second, { exact: true })).toBeVisible({ timeout: 2000 });
    } finally {
        historyGate.resolve();
    }
    await expect(page.locator("#history-status")).toHaveText("");
    await expect(page.getByText(first, { exact: true })).toHaveCount(1);
    await expect(page.getByText(second, { exact: true })).toHaveCount(1);
});

// Raumwechsel müssen die alte Verbindung und ihren verzögerten Abruf abschliessen.
test("trennt Räume und ignoriert nach A–B–A die alte Antwort", async ({ page, request }) => {
    const firstHistory = Promise.withResolvers();
    let heldFirstRoom = false;
    const staleText = randomUUID();
    await page.route("**/api/messages?*", async route => {
        const url = route.request().url();
        if (!heldFirstRoom && url.includes(roomA)) {
            heldFirstRoom = true;
            await firstHistory.promise;
            try {
                await route.fulfill({ json: [{
                    id: staleText, roomId: roomA, senderId: "stale", senderName: "Alt",
                    sentAt: "2026-12-18T00:00:00Z", content: staleText
                }] });
            } catch {
                // Der Browser darf die alte Anfrage bereits abgebrochen haben.
            }
            return;
        }
        await route.continue();
    });

    await page.goto("/");
    await join(page, roomA, "Raum A");
    const history = page.locator("#history-status");
    await expect(history).toHaveText("Verlauf wird geladen …");
    await expect.poll(() => heldFirstRoom).toBe(true);
    const leave = page.getByRole("button", { name: "Raum wechseln" });
    const roomAMessage = randomUUID();
    const roomBMessage = randomUUID();
    try {
        await leave.click();
        await join(page, roomB, "Raum B");
        await expect(page.locator("#connection-status")).toHaveText("Verbunden");
        await expect(history).not.toHaveText(/Verbindung|wird geladen/);
        await send(request, roomA, roomAMessage);
        await send(request, roomB, roomBMessage);
        await expect(page.getByText(roomBMessage, { exact: true })).toBeVisible({ timeout: 2000 });
        await expect(page.getByText(roomAMessage, { exact: true })).toHaveCount(0);

        await leave.click();
        await join(page, roomA, "Raum A");
        await expect(page.getByText(roomAMessage, { exact: true })).toBeVisible();
        await expect(page.getByText(roomBMessage, { exact: true })).toHaveCount(0);
    } finally {
        firstHistory.resolve();
    }
    const next = randomUUID();
    await send(request, roomA, next);
    await expect(page.getByText(next, { exact: true })).toBeVisible({ timeout: 2000 });
    await expect(page.getByText(staleText, { exact: true })).toHaveCount(0);
});
