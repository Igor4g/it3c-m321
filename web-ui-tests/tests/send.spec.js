import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

/** Bereitet ein Browserfenster im Chat für die Sendeprüfung vor. */
async function join(page, name) {
    await page.goto("/");
    await page.getByLabel("Dein Name").fill(name);
    await page.getByRole("button", { name: "Raum betreten" }).click();
    await expect(page.locator("#connection-status")).toHaveText("Verbunden");
    const history = page.locator("#history-status");
    await expect(history).not.toHaveText(/Verbindung|wird geladen/);
}

/** Sendet den Text über das Formular und prüft ihn beim Gegenüber. */
async function sendAndCheck(sender, recipient, message) {
    await sender.getByLabel("Nachricht", { exact: true }).fill(message);
    await sender.getByRole("button", { name: "Senden", exact: true }).click();
    const foreignText = recipient.getByText(message, { exact: true });
    await expect(foreignText).toBeVisible({ timeout: 2000 });
    const sourceRow = sender.getByRole("listitem").filter({ hasText: message });
    const recipientRow = recipient.getByRole("listitem").filter({ hasText: message });
    await expect(sourceRow).toHaveCount(1);
    await expect(sourceRow).toHaveClass("message message--own");
    await expect(recipientRow).toHaveCount(1);
    await expect(recipientRow).toHaveClass("message");
}

// Zwei Fenster schreiben je drei Beiträge über den echten Nachrichtenweg.
test("liefert sechs eindeutige Beiträge über POST und SSE", async ({ page, context }) => {
    const other = await context.newPage();
    await join(page, "Lea");
    await join(other, "Igor");
    for (let index = 0; index < 3; index += 1) {
        await sendAndCheck(page, other, randomUUID());
        await sendAndCheck(other, page, randomUUID());
    }
});

// Ein Sendefehler lässt den Entwurf stehen. Nur ein weiterer Klick sendet erneut.
test("erhält den Entwurf bei einem Fehler und kann erneut senden", async ({ page }) => {
    let posts = 0;
    await page.route("**/api/messages", async route => {
        posts += 1;
        if (posts === 1) {
            await route.fulfill({ status: 502, contentType: "text/html", body: "Bad Gateway" });
            return;
        }
        await route.continue();
    });
    await join(page, "Lea");
    const draft = page.getByLabel("Nachricht", { exact: true });
    const sendButton = page.getByRole("button", { name: "Senden", exact: true });
    await expect(sendButton).toBeDisabled();
    await draft.fill("   ");
    await expect(sendButton).toBeDisabled();
    expect(posts).toBe(0);

    const message = randomUUID();
    await draft.fill(message);
    await sendButton.click();
    await expect(page.getByRole("alert")).toContainText("konnte nicht gesendet werden");
    await expect(draft).toHaveValue(message);
    expect(posts).toBe(1);
    await sendButton.click();
    await expect(draft).toHaveValue("");
    await expect(page.getByText(message, { exact: true })).toHaveCount(1);
    expect(posts).toBe(2);
});

// Eine Antwort auf einen früheren Entwurf darf neuen Text nicht löschen.
test("bewahrt einen neuen Entwurf während einer langsamen Antwort", async ({ page }) => {
    const responseGate = Promise.withResolvers();
    await page.route("**/api/messages", async route => {
        const response = await route.fetch();
        await responseGate.promise;
        await route.fulfill({ response });
    });
    await join(page, "Lea");
    const draft = page.getByLabel("Nachricht", { exact: true });
    const sendButton = page.getByRole("button", { name: "Senden", exact: true });
    const first = randomUUID();
    const next = randomUUID();
    await draft.fill(first);
    await sendButton.click();
    try {
        await expect(sendButton).toBeDisabled();
        await draft.fill(next);
        await expect(sendButton).toBeDisabled();
    } finally {
        responseGate.resolve();
    }
    await expect(sendButton).toBeEnabled();
    await expect(draft).toHaveValue(next);
    await expect(page.getByText(first, { exact: true })).toHaveCount(1);
});

// Auch eine bewusste Neueingabe desselben Texts gehört dem nächsten Entwurf.
test("behält einen neu eingegebenen identischen Entwurf", async ({ page }) => {
    const responseGate = Promise.withResolvers();
    await page.route("**/api/messages", async route => {
        const response = await route.fetch();
        await responseGate.promise;
        await route.fulfill({ response });
    });
    await join(page, "Lea");
    const draft = page.getByLabel("Nachricht", { exact: true });
    const sendButton = page.getByRole("button", { name: "Senden", exact: true });
    const text = randomUUID();
    await draft.fill(text);
    await sendButton.click();
    try {
        await draft.fill("");
        await draft.fill(text);
    } finally {
        responseGate.resolve();
    }
    await expect(sendButton).toBeEnabled();
    await expect(draft).toHaveValue(text);
    await expect(page.getByText(text, { exact: true })).toHaveCount(1);
});
