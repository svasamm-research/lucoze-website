// Shared controller for the /in/contact and /in/design-partner forms.
//
// Contract:
//   - name is required
//   - name and a valid phone are required (Mithun, 17 Nov 2026: a lead came in with an email and
//     no number, and the team calls to scope). Email is optional; if typed it must be valid.
//   - submit POSTs to the lucoze-lead-form Lambda (PUBLIC_LEAD_URL), which emails
//     sales@svasamm.com. It replaced Frappe's admin.lucoze.com on 27 Sep 2026.
//   - on builds with no PUBLIC_LEAD_URL, we skip the network
//     and go straight to the success state so the page still feels alive.

import { track } from "./analytics";
import { SALES_EMAIL } from "../data/contact";
import { fromButton, fromPage } from "./visit-events";

type Source = "contact" | "design-partner" | "demo" | "abdm-check" | "abdm-setup-help";

// The admin's submit_lead only whitelists these sources (else "Invalid form
// source"). A "demo", "abdm-check" or "abdm-setup-help" enquiry is a contact-type
// lead, so we send "contact" to the API — the analytics events below keep the real
// source for reporting. ⚠️ EVERY Source MUST have an entry here or the payload gets
// source=undefined → "Invalid form source" (Astro build does NOT type-check this).
const API_SOURCE: Record<Source, "contact" | "design-partner"> = {
	contact: "contact",
	"design-partner": "design-partner",
	demo: "contact",
	"abdm-check": "contact",
	"abdm-setup-help": "contact",
};

interface InitOptions {
	source: Source;
	successHref: string;
}

interface LucozeTrackerGlobal {
	trackFormField?: (field: string, value: string) => void;
	trackFormAbandon?: () => void;
}

// The phone's country comes from the picker before it (CountryCode.astro, 10 Nov 2026): the number
// must have that country's length, and is sent as "+<code> <number>". India: 10 digits, never
// starting with 0 (a desk line may be a landline, so not only 6–9).
export function phoneCheck(sel: HTMLSelectElement | null, raw: string) {
	const o = sel?.selectedOptions[0];
	const d = o?.dataset.d ?? "91";
	const min = Number(o?.dataset.min ?? 10);
	const max = Number(o?.dataset.max ?? 10);
	const typed = raw.trim().replace(new RegExp(`^\\+\\s*${d}[\\s-]*`), ""); // "+91 …" typed too
	const digits = typed.replace(/\D/g, "").replace(/^0/, "");
	return {
		ok: digits.length >= min && digits.length <= max,
		full: `+${d} ${digits}`,
		max,
		name: o?.dataset.n ?? "India",
	};
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getTracker = (): LucozeTrackerGlobal | undefined =>
	(window as unknown as { LucozeTracker?: LucozeTrackerGlobal }).LucozeTracker;

const getVisitorId = (): string | null => {
	try {
		return window.localStorage.getItem("lucoze-visitor-id");
	} catch {
		return null;
	}
};

const extractError = (data: unknown, status: number): string => {
	const payload = (data || {}) as Record<string, unknown>;
	// The Lambda answers { ok: false, error: "<a sentence for a person>" }.
	if (typeof payload["error"] === "string" && payload["error"]) return payload["error"] as string;
	const serverMessages = payload["_server_messages"];
	if (typeof serverMessages === "string") {
		try {
			const arr = JSON.parse(serverMessages) as string[];
			if (arr.length > 0) {
				const first = JSON.parse(arr[0]) as { message?: string };
				if (first.message) return first.message;
			}
		} catch {
			/* fall through */
		}
	}
	const msg = payload["message"];
	if (typeof msg === "string") return msg;
	return `Request failed (${status}).`;
};

export function initLeadForm({ source }: InitOptions): void {
	const form = document.querySelector<HTMLFormElement>("[data-contact-form]");
	if (!form) return;

	const card = document.querySelector<HTMLElement>("[data-contact-card]");
	const success = document.querySelector<HTMLElement>("[data-contact-success]");
	const submitBtn = form.querySelector<HTMLButtonElement>("[data-contact-submit]");
	const submitLabel = form.querySelector<HTMLElement>("[data-contact-submit-label]");
	const errorEl = form.querySelector<HTMLElement>("[data-contact-error]");
	const phoneInput = form.querySelector<HTMLInputElement>('input[name="phone"]');
	const ccSel = form.querySelector<HTMLSelectElement>("[data-cc]");
	const phoneWrap = form.querySelector<HTMLElement>("[data-phone-wrap]");
	const phoneErr = form.querySelector<HTMLElement>("[data-phone-err]");
	const emailInput = form.querySelector<HTMLInputElement>('input[name="email"]');
	const emailErr = form.querySelector<HTMLElement>("[data-email-err]");
	const nameInput = form.querySelector<HTMLInputElement>('input[name="name"]');
	const resetBtn = document.querySelector<HTMLButtonElement>("[data-contact-reset");

	const LEAD_URL = import.meta.env.PUBLIC_LEAD_URL as string | undefined;

	const originalSubmitText = submitLabel?.textContent ?? "Submit";

	const showError = (msg: string) => {
		if (!errorEl) return;
		errorEl.textContent = msg;
		errorEl.hidden = false;
	};
	const clearError = () => {
		if (errorEl) errorEl.hidden = true;
	};

	const setLoading = (loading: boolean) => {
		if (submitBtn) submitBtn.disabled = loading;
		if (submitLabel) submitLabel.textContent = loading ? "Sending…" : originalSubmitText;
		if (submitBtn) submitBtn.style.opacity = loading ? "0.6" : "1";
	};

	const showSuccess = () => {
		form.dataset.submitted = "true";
		// Conversion event — dual-emitted to Plausible + GA4 via track().
		track("Lead Submitted", { source, from_page: fromPage(), from_button: fromButton() });
		if (card) card.hidden = true;
		if (success) {
			success.hidden = false;
			success.scrollIntoView({ behavior: "smooth", block: "center" });
		}
	};

	const showFormAgain = () => {
		form.dataset.submitted = "";
		if (success) success.hidden = true;
		if (card) card.hidden = false;
		if (nameInput) nameInput.focus();
	};

	// Strip non-digits, cap at 10. Mirrors the handoff's `setPhone`.
	if (phoneInput) {
		phoneInput.addEventListener("input", () => {
			const cleaned = phoneInput.value.replace(/\D/g, "").slice(0, phoneCheck(ccSel, "").max + 1);
			if (cleaned !== phoneInput.value) phoneInput.value = cleaned;
			updateValidity();
		});
	}
	ccSel?.addEventListener("change", () => updateValidity());
	if (emailInput) {
		emailInput.addEventListener("input", () => updateValidity());
	}
	if (nameInput) {
		nameInput.addEventListener("input", () => updateValidity());
	}

	const updateValidity = () => {
		const name = (nameInput?.value || "").trim();
		const phone = (phoneInput?.value || "").trim();
		const email = (emailInput?.value || "").trim();
		const pc = phoneCheck(ccSel, phone);
		const phoneOk = pc.ok;
		if (phoneErr) phoneErr.textContent = ` Enter a valid phone number for ${pc.name}. `;
		const emailOk = EMAIL_RE.test(email);

		// Show field-level errors only when the user has typed something invalid,
		// not when the field is empty (low-friction, matches the handoff).
		if (phoneWrap) phoneWrap.classList.toggle("reach-phone--bad", Boolean(phone && !phoneOk));
		if (phoneErr) phoneErr.hidden = !(phone && !phoneOk);
		if (emailInput) emailInput.style.borderColor = email && !emailOk ? "var(--error, #b1342a)" : "";
		if (emailErr) emailErr.hidden = !(email && !emailOk);

		const valid = Boolean(name && phoneOk && (!email || emailOk));
		if (submitBtn) {
			submitBtn.disabled = !valid;
			submitBtn.style.opacity = valid ? "1" : "0.5";
		}
		return { name, phone: pc.full, email, phoneOk, emailOk, valid };
	};

	// Wire LucozeTracker form-field hooks. The admin's FORM_FIELD_MAP
	// recognises `customer_name`, `phone`, `email` — we use those keys.
	const FIELD_KEYS: Record<string, string> = {
		name: "customer_name",
		phone: "phone",
		email: "email",
	};
	for (const [inputName, mappedName] of Object.entries(FIELD_KEYS)) {
		const input = form.querySelector<HTMLInputElement>(`[name="${inputName}"]`);
		if (!input) continue;
		input.addEventListener("blur", () => {
			const v = input.value.trim();
			if (v) getTracker()?.trackFormField?.(mappedName, v);
		});
	}

	// Form abandon — fires on tab close if user touched the form but never
	// reached the success state. Same pattern as the signup page.
	let formInteracted = false;
	form.addEventListener("input", () => {
		// Funnel entry — fire once on first interaction (pairs with "Lead Submitted").
		if (!formInteracted)
			track("Lead Form Started", { source, from_page: fromPage(), from_button: fromButton() });
		formInteracted = true;
	});

	// Where they stopped: the field they were last in and how many required fields hold a value
	// (a count, never a value). Once per page view, on pagehide or the tab going hidden.
	let lastField = "(none)";
	let leftFired = false;
	form.addEventListener("focusin", (e) => {
		const n = (e.target as HTMLInputElement | null)?.name;
		if (n) lastField = n;
	});
	const fieldLeft = () => {
		if (leftFired || !formInteracted || form.dataset.submitted === "true") return;
		leftFired = true;
		const req = Array.from(form.querySelectorAll<HTMLInputElement>("[required]"));
		const filled = req.filter((i) => i.value.trim() !== "").length;
		track("Lead Form Field Left", {
			source,
			field: lastField,
			filled: `${filled} of ${req.length}`,
		});
	};
	window.addEventListener("pagehide", fieldLeft);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") fieldLeft();
	});
	window.addEventListener("beforeunload", () => {
		if (formInteracted && form.dataset.submitted !== "true") {
			getTracker()?.trackFormAbandon?.();
		}
	});

	form.addEventListener("submit", async (e) => {
		e.preventDefault();
		clearError();
		const { name, phone, email, phoneOk, emailOk, valid } = updateValidity();
		if (!valid) {
			// Our own check refused the send: say which field first, and why (never the value).
			const field = !name ? "name" : !phoneOk ? "phone" : "email";
			const typed = field === "phone" ? (phoneInput?.value || "").trim() : "x";
			track("Lead Form Error", { source, field, reason: typed ? "invalid" : "missing" });
			return;
		}

		// Pass the salutation as a separate field so the admin can split
		// first/last name cleanly. Prepending it into `name` ends up filling
		// first_name with the title and leaves the CRM list view's Full
		// Name column showing just "Dr.".
		const titleSel = form.querySelector<HTMLSelectElement>('select[name="title"]');
		const title = (titleSel?.value || "").trim();

		// The demo form's two optional answers. They go as their own fields, and also as one line in
		// `clinic`, which the Lambda already mails ("Clinic: Hospital, 40 beds"), so nothing is lost
		// before the Lambda learns the new keys.
		const facilityFields = () => {
			const kind = (
				form.querySelector<HTMLSelectElement>('select[name="facility_type"]')?.value || ""
			).trim();
			const raw = (form.querySelector<HTMLInputElement>('input[name="beds"]')?.value || "").trim();
			const n = Number(raw);
			const beds = raw && Number.isInteger(n) && n > 0 ? String(n) : "";
			const line = [kind, beds ? `${beds} beds` : ""].filter(Boolean).join(", ");
			return {
				...(kind ? { facility_type: kind } : {}),
				...(beds ? { beds } : {}),
				...(line ? { clinic: line } : {}),
			};
		};

		// No lead endpoint configured: skip network, fall straight through.
		if (!LEAD_URL) {
			showSuccess();
			return;
		}

		setLoading(true);
		try {
			const body = {
				name,
				title,
				source: API_SOURCE[source],
				phone: phoneOk ? phone : null,
				email: emailOk ? email : null,
				visitor_id: getVisitorId(),
				...facilityFields(),
			};
			const res = await fetch(LEAD_URL, {
				method: "POST",
				headers: { "Content-Type": "application/json", Accept: "application/json" },
				body: JSON.stringify(body),
			});
			let data: unknown = {};
			try {
				data = await res.json();
			} catch {
				/* non-JSON */
			}
			if (!res.ok) {
				track("Lead Form Error", { source, field: "server", reason: "failed" });
				showError(extractError(data, res.status));
				return;
			}
			showSuccess();
		} catch {
			track("Lead Form Error", { source, field: "server", reason: "failed" });
			showError(`Couldn't reach the server. Try again, or email ${SALES_EMAIL} directly.`);
		} finally {
			setLoading(false);
		}
	});

	if (resetBtn) resetBtn.addEventListener("click", () => showFormAgain());

	// Run once on load in case the browser autofilled fields before our listeners attached.
	updateValidity();
}
