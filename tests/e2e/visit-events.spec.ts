import { test, expect, type Page } from "@playwright/test";

// Visit-to-lead events (4 Dec 2026). window.plausible is stubbed; calls persist in sessionStorage so
// they survive a real navigation between two pages.
type Ev = [string, Record<string, string> | undefined];
test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		(window as any).plausible = (n: string, o: any) => {
			const a = JSON.parse(sessionStorage.getItem("__ev") || "[]");
			a.push([n, o && o.props]);
			sessionStorage.setItem("__ev", JSON.stringify(a));
		};
	});
});
const events = async (page: Page, name: string): Promise<Ev[]> =>
	(await page.evaluate(() => JSON.parse(sessionStorage.getItem("__ev") || "[]"))).filter(
		(e: Ev) => e[0] === name,
	);

test("a demo button click reaches the form's Lead Form Started with from_button and from_page", async ({
	page,
}) => {
	await page.goto("/in/pricing/");
	await page.locator('a[href="/in/demo/"]:visible').first().click();
	await page.waitForURL("**/in/demo/");
	await page.locator('input[name="name"]').fill("Test");
	const started = await events(page, "Lead Form Started");
	expect(started).toHaveLength(1);
	expect(started[0][1]).toMatchObject({ source: "demo", from_page: "/in/pricing/" });
	expect(started[0][1]!.from_button).toMatch(/demo|trial|call/i);
	expect(started[0][1]!.from_button).not.toBe("(none)");
});

test("a refused send fires Lead Form Error with the field and the reason, never a value", async ({
	page,
}) => {
	await page.goto("/in/demo/");
	await page.locator('input[name="name"]').fill("Test");
	await page.locator("[data-contact-form]").evaluate((f: HTMLFormElement) => f.requestSubmit());
	const err = await events(page, "Lead Form Error");
	expect(err).toHaveLength(1);
	expect(err[0][1]).toEqual({ source: "demo", field: "phone", reason: "missing" });
});

test("leaving the page after one field fires Lead Form Field Left once", async ({ page }) => {
	await page.goto("/in/demo/");
	await page.locator('input[name="name"]').fill("Test");
	await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
	await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
	const left = await events(page, "Lead Form Field Left");
	expect(left).toHaveLength(1);
	expect(left[0][1]).toEqual({ source: "demo", field: "name", filled: "1 of 2" });
});

test("Lead Form Field Left stays quiet when the form was never started", async ({ page }) => {
	await page.goto("/in/demo/");
	await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
	expect(await events(page, "Lead Form Field Left")).toHaveLength(0);
});

test("Section Seen fires once per section on a features page", async ({ page }) => {
	await page.goto("/in/features/appointments/");
	for (const pass of [0, 1]) {
		const n = await page.locator("[data-section]").count();
		for (let i = 0; i < n; i++) {
			await page.locator("[data-section]").nth(i).scrollIntoViewIfNeeded();
			await page
				.locator("[data-section]")
				.nth(i)
				.evaluate((e) => e.scrollIntoView({ block: "center" }));
			await page.waitForTimeout(80);
		}
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.waitForTimeout(120);
		expect(pass).toBeLessThan(2);
	}
	const seen = (await events(page, "Section Seen")).map((e) => e[1]!.section);
	expect(new Set(seen).size).toBe(seen.length);
	expect(seen).toEqual(expect.arrayContaining(["hero", "capabilities", "faq", "cta"]));
});

test("FAQ Open fires on open, once, and not on close", async ({ page }) => {
	await page.goto("/in/features/appointments/");
	const sum = page.locator(".faq-compact summary").first();
	const q = ((await sum.textContent()) || "").replace(/\s+/g, " ").trim().slice(0, 80);
	await sum.click();
	await expect.poll(async () => (await events(page, "FAQ Open")).length).toBe(1);
	await sum.click();
	await page.waitForTimeout(200);
	const open = await events(page, "FAQ Open");
	expect(open).toHaveLength(1);
	expect(open[0][1]).toEqual({ question: q });
});

test("Contact Copy fires for our phone and e-mail, not for other text", async ({ page }) => {
	await page.goto("/in/contact/");
	const copy = (text: string) =>
		page.evaluate((t) => {
			const p = document.createElement("p");
			p.textContent = t;
			document.body.append(p);
			const r = document.createRange();
			r.selectNodeContents(p);
			const s = window.getSelection()!;
			s.removeAllRanges();
			s.addRange(r);
			document.dispatchEvent(new Event("copy"));
		}, text);
	await copy("+91 82178 20249");
	await copy("sales@svasamm.com");
	await copy("hello world");
	const c = await events(page, "Contact Copy");
	expect(c.map((e) => e[1])).toEqual([{ what: "phone" }, { what: "email" }]);
});
