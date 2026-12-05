// Visit-to-lead events (4 Dec 2026, web-dev/docs/plausible-goals.md "Added 4 Dec 2026").
// Everything goes through track(). No typed value ever leaves the page: only field names,
// counts, fixed section ids, the first 80 characters of an FAQ question, and "phone"/"email".
import { track } from "./analytics";
import { PHONE_TEL, SALES_EMAIL, SUPPORT_EMAIL, FOUNDER_EMAIL } from "../data/contact";

const K_BUTTON = "lucoze-from-button";
const K_FROM = "lucoze-from-page";
const K_CUR = "lucoze-cur-page";

const get = (k: string): string | null => {
	try {
		return window.sessionStorage.getItem(k);
	} catch {
		return null;
	}
};
const set = (k: string, v: string) => {
	try {
		window.sessionStorage.setItem(k, v);
	} catch {
		/* private mode: the props fall back to (none) */
	}
};

// The words of the last demo button clicked in this tab.
export function rememberDemoButton(text: string | null | undefined): void {
	const words = (text || "").replace(/→/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
	if (words) set(K_BUTTON, words);
}

export const fromButton = (): string => get(K_BUTTON) || "(none)";
export const fromPage = (): string => get(K_FROM) || "(none)";

// The previous same-site path, kept on every page load (this site has no ClientRouter, so a page
// load is a navigation). A reload of the same page keeps what it had.
function recordFromPage(): void {
	const cur = window.location.pathname;
	const last = get(K_CUR);
	if (last !== cur) {
		let from = last;
		if (!from) {
			try {
				const r = new URL(document.referrer);
				if (r.origin === window.location.origin) from = r.pathname;
			} catch {
				/* no referrer */
			}
		}
		set(K_FROM, from || "(none)");
	}
	set(K_CUR, cur);
}

const SECTION_PAGES = /^\/in\/(solutions|features)\/|^\/in\/pricing\/?$|^\/in\/?$/;

function watchSections(): void {
	if (!SECTION_PAGES.test(window.location.pathname) || !("IntersectionObserver" in window)) return;
	const seen = new Set<string>();
	const io = new IntersectionObserver(
		(entries) => {
			for (const en of entries) {
				if (!en.isIntersecting) continue;
				const id = (en.target as HTMLElement).dataset.section;
				if (!id || seen.has(id)) continue;
				seen.add(id);
				track("Section Seen", { section: id });
			}
		},
		{ rootMargin: "0px 0px -50% 0px", threshold: 0 },
	);
	document.querySelectorAll<HTMLElement>("[data-section]").forEach((el) => io.observe(el));
}

function watchFaq(): void {
	// <details> toggle does not bubble, so listen in the capture phase.
	document.addEventListener(
		"toggle",
		(e) => {
			const d = e.target;
			if (!(d instanceof HTMLDetailsElement) || !d.open || !d.closest(".faq-compact")) return;
			const q = (d.querySelector("summary")?.textContent || "").replace(/\s+/g, " ").trim();
			if (q) track("FAQ Open", { question: q.slice(0, 80) });
		},
		true,
	);
}

const PHONE_DIGITS = PHONE_TEL.replace(/\D/g, "").slice(-10);
const EMAILS = [SALES_EMAIL, SUPPORT_EMAIL, FOUNDER_EMAIL].map((m) => m.toLowerCase());

function watchCopy(): void {
	document.addEventListener("copy", () => {
		const sel = (window.getSelection()?.toString() || "").trim();
		if (!sel || sel.length > 80) return; // a whole-page copy is not a contact copy
		if (sel.replace(/\D/g, "").includes(PHONE_DIGITS)) track("Contact Copy", { what: "phone" });
		else if (EMAILS.some((m) => sel.toLowerCase().includes(m)))
			track("Contact Copy", { what: "email" });
	});
}

export function initVisitEvents(): void {
	recordFromPage();
	watchSections();
	watchFaq();
	watchCopy();
}
