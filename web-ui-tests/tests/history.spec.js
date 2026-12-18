import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const roomA = "11111111-1111-4111-8111-111111111111";

/** Füllt die gemeinsame Geschichte über den regulären POST-Weg. */
async function seed(request, senderId, senderName, content) {
    const response = await request.post("/api/messages", {
        data: { roomId: roomA, senderId, senderName, content }
    });
    expect(response.status()).toBe(202);
    return response.json();
}

/** Wählt Raum A wie beim manuellen Einstieg. */
async function enterRoom(page, name) {
    await page.goto("/");
    await page.getByLabel("Dein Name").fill(name);
    await page.getByRole("button", { name: "Raum betreten" }).click();
    await expect(page.getByRole("heading", { name: "Raum A" })).toBeVisible();
}

// Ein fremder Beitrag muss trotz HTML-Zeichen vollständig als Text erscheinen.
test("zeigt fremden Text sicher und bricht einen langen Beitrag um", async ({ page, request }) => {
    const marker = randomUUID();
    const name = `<em>${marker}</em>`;
    const text = `<img alt="Nachricht"> ${marker}`;
    const longText = marker.replaceAll("-", "").repeat(63).slice(0, 2000);
    const accepted = await seed(request, marker, name, text);
    const acceptedLong = await seed(request, marker, name, longText);
    await expect.poll(async () => {
        const response = await request.get(`/api/messages?roomId=${roomA}`);
        const messages = await response.json();
        const present = messages.filter(message => message.id === accepted.id || message.id === acceptedLong.id);
        return present.length;
    }).toBe(2);

    await enterRoom(page, "Lea");
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.locator(".message-content")).toHaveText(text);
    await expect(message.locator("strong")).toHaveText(name);
    await expect(message.locator("img, em")).toHaveCount(0);
    await expect(message.locator("time")).toHaveAttribute("datetime", accepted.sentAt);
    const largeMessage = page.getByRole("listitem").filter({ hasText: longText });
    await expect(largeMessage).toBeVisible();
    const chronologicalContents = await page.locator(".message-content").allTextContents();
    expect(chronologicalContents.indexOf(text)).toBeLessThan(chronologicalContents.indexOf(longText));
    expect(await largeMessage.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

// Bei gleichem Anzeigenamen entscheidet nur die Fenster-ID über die Darstellung.
test("unterscheidet eigene und fremde Nachrichten bei gleichem Namen", async ({ browser, request, baseURL }) => {
    const name = randomUUID();
    const text = `Nachricht von ${name}`;
    const accepted = await seed(request, "1-2-3-4", name, text);
    await expect.poll(async () => {
        const response = await request.get(`/api/messages?roomId=${roomA}`);
        const messages = await response.json();
        return messages.some(message => message.id === accepted.id);
    }).toBe(true);

    const settings = { baseURL, viewport: { width: 380, height: 720 } };
    const first = await browser.newPage(settings);
    const second = await browser.newPage(settings);
    try {
        // Eine feste Zufallsfolge simuliert den Absender der vorbereiteten Nachricht.
        await first.addInitScript(() => {
            crypto.getRandomValues = values => {
                values.set([1, 2, 3, 4]);
                return values;
            };
        });
        await enterRoom(first, name);
        await enterRoom(second, name);
        const ownMessage = first.getByRole("listitem").filter({ hasText: text });
        const foreignMessage = second.getByRole("listitem").filter({ hasText: text });
        await expect(ownMessage.locator("strong")).toHaveText(`${name} (du)`);
        await expect(foreignMessage.locator("strong")).toHaveText(name);
    } finally {
        await first.close();
        await second.close();
    }
});

// Ein Ladefehler hat einen eigenen Zustand und vermischt sich nicht mit einem leeren Verlauf.
test("zeigt einen Ladefehler und danach den leeren Raum", async ({ page }) => {
    // Der simulierte leere Raum erhält keine Beiträge aus parallel laufenden Live-Tests.
    await page.route("**/api/stream?*", async route => {
        await route.fulfill({ contentType: "text/event-stream", body: ": connected\n\n" });
    });
    let attempts = 0;
    await page.route("**/api/messages?*", async route => {
        attempts += 1;
        if (attempts === 1) {
            await route.fulfill({ status: 503, json: {} });
            return;
        }
        await route.fulfill({ json: [] });
    });
    await enterRoom(page, "Lea");
    const status = page.getByRole("status");
    await expect(status).toHaveText("Der Verlauf konnte nicht geladen werden.");
    await page.getByRole("button", { name: "Verlauf erneut laden" }).click();
    await expect(status).toHaveText("Noch keine Nachrichten.");
});
