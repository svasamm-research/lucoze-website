// The 4 Dec 2026 audit changes (docs/seo-reports/audit-2026-12-04-lucoze.md in web-dev).
// Each test fails without its change.
import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { SITE } from "./site.config";

function htmlFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((n) => {
		const p = join(dir, n);
		return statSync(p).isDirectory() ? htmlFiles(p) : p.endsWith(".html") ? [p] : [];
	});
}

// Promises the company does not keep: a named CSM (Mithun, 3 Oct 2026), a SOC 2 Type II claim and a
// 99.9% uptime SLA with service credits (no report, no contract behind them).
test("no built page promises a CSM, SOC 2, a 99.9% uptime SLA or service credits", () => {
	const bad: string[] = [];
	for (const f of htmlFiles(SITE.built)) {
		const html = readFileSync(f, "utf8");
		if (/\bCSM\b|customer success manager|SOC ?2|99\.9\s?%|uptime SLA|service credit/i.test(html))
			bad.push(f);
	}
	expect(bad).toEqual([]);
});

test("the hospital plan names its implementation manager and no CSM", async ({ page }) => {
	await page.goto("/in/solutions/hospitals/");
	await expect(page.getByText("Implementation manager for 60 days.")).toBeVisible();
	await expect(page.locator("main")).not.toContainText("CSM");
});

test("Terms and Privacy still agree: refund clause stays, no SLA or credit left to refer to", async ({
	page,
}) => {
	await page.goto("/in/terms/");
	const t = (await page.locator("main").innerText()).toLowerCase();
	expect(t).toContain("pro-rata refund");
	expect(t).not.toContain("sla");
	await page.goto("/in/privacy/");
	const p = (await page.locator("main").innerText()).toLowerCase();
	expect(p).toContain("access controls");
	expect(p).not.toContain("soc 2");
});

test("home says clinics go live in 14 days and hospitals in up to 60, not a bare 14", async ({
	page,
}) => {
	await page.goto("/in/");
	const text = await page.locator("body").innerText();
	// "Clinics live in 14 days" is fine; a bare "Live in 14 days" is not.
	expect(text).not.toMatch(/(^|[^s] )live in 14 days/i);
	expect(text).toContain("Clinics live in 14 days, hospitals in up to 60");
});

test("the demo form asks the kind of place and beds, both optional, and sends them", async ({
	page,
}) => {
	let posted: Record<string, unknown> | null = null;
	await page.route("https://lead.test/**", async (r) => {
		posted = r.request().postDataJSON();
		await r.fulfill({
			status: 200,
			contentType: "application/json",
			headers: { "access-control-allow-origin": "*" },
			body: '{"ok":true}',
		});
	});
	await page.goto("/in/demo/");
	await expect(page.locator("#c-facility")).toBeVisible();
	await expect(page.locator("#c-beds")).toBeVisible();
	await expect(page.locator("#c-facility option")).toHaveText([
		"Choose one",
		"Clinic",
		"Nursing home",
		"Hospital",
	]);
	await page.fill("#c-name", "Testing");
	await page.fill("#c-phone", "9830012345");
	await page.selectOption("#c-facility", "Hospital");
	await page.fill("#c-beds", "40");
	await page.locator("[data-contact-submit]").click();
	await expect(page.locator("[data-contact-success]")).toBeVisible();
	expect(posted).toMatchObject({
		facility_type: "Hospital",
		beds: "40",
		clinic: "Hospital, 40 beds",
	});
});

test("the demo form still sends when the two new answers are left empty", async ({ page }) => {
	let posted: Record<string, unknown> | null = null;
	await page.route("https://lead.test/**", async (r) => {
		posted = r.request().postDataJSON();
		await r.fulfill({
			status: 200,
			contentType: "application/json",
			headers: { "access-control-allow-origin": "*" },
			body: '{"ok":true}',
		});
	});
	await page.goto("/in/demo/");
	await page.fill("#c-name", "Testing");
	await page.fill("#c-phone", "9830012345");
	await page.locator("[data-contact-submit]").click();
	await expect(page.locator("[data-contact-success]")).toBeVisible();
	expect(posted).not.toHaveProperty("facility_type");
	expect(posted).not.toHaveProperty("beds");
});

test("the contact form does not show the demo-only fields", async ({ page }) => {
	await page.goto("/in/contact/");
	await expect(page.locator("#c-facility")).toHaveCount(0);
});

// Each specialty page is titled and described for its own search. No outcome promises (NMC).
test("every specialty page has its own title and description within length", async () => {
	const dir = "src/content/specialties";
	const seenT = new Set<string>();
	const seenD = new Set<string>();
	for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
		const slug = f.replace(".json", "");
		const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
		expect(j.seoTitle, `${slug} seoTitle`).toBeTruthy();
		expect(j.metaDescription, `${slug} metaDescription`).toBeTruthy();
		expect(j.seoTitle.length, `${slug} seoTitle length`).toBeLessThanOrEqual(51);
		expect(j.metaDescription.length, `${slug} description length`).toBeLessThanOrEqual(155);
		expect(j.metaDescription, `${slug} ends a sentence`).toMatch(/[.!?]$/);
		expect(`${j.seoTitle} ${j.metaDescription}`, `${slug} promises`).not.toMatch(
			/guarantee|boost|increase|grow your|more patients|revenue|higher|cure|best|#1/i,
		);
		const html = readFileSync(join(SITE.built, "in/specialties", slug, "index.html"), "utf8");
		const title = html.match(/<title>([^<]*)<\/title>/)![1];
		const desc = html.match(/<meta name="description" content="([^"]*)"/)![1];
		expect(title).toContain(j.seoTitle.replace(/&/g, "&amp;"));
		expect(title).not.toContain("Lucoze HMS");
		expect(title.length).toBeLessThanOrEqual(60);
		expect(desc.length).toBeLessThanOrEqual(155);
		expect(seenT.has(title), `${slug} title is a duplicate`).toBe(false);
		expect(seenD.has(desc), `${slug} description is a duplicate`).toBe(false);
		seenT.add(title);
		seenD.add(desc);
	}
	expect(seenT.size).toBe(8);
});
