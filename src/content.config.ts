import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const blog = defineCollection({
	loader: glob({ pattern: "**/*.{md,mdx}", base: "./src/content/blog" }),
	schema: z.object({
		title: z.string(),
		dek: z.string(),
		category: z.string(),
		author: z.string(),
		date: z.coerce.date(),
		// Content-refresh signal. Set when a post is materially updated (facts
		// re-verified, images/sections added) so `dateModified` and the byline
		// reflect the refresh — fresh content is markedly more likely to be cited
		// in AI answers. Leave unset for never-revised posts (dateModified = date).
		updated: z.coerce.date().optional(),
		readMins: z.number().int().positive(),
		composite: z.boolean().default(false),
		draft: z.boolean().default(false),
		ogImage: z.string().optional(),
		// Optional in-article hero. `heroImage` is a site-absolute path (e.g.
		// "/blog/slug.svg"); `heroAlt` is required-when-present descriptive alt
		// text (falls back to the title). Rendered at the top of the post body.
		heroImage: z.string().optional(),
		heroAlt: z.string().optional(),
		// Topic-cluster grouping (hub & spoke). Posts sharing a `cluster` cross-link
		// automatically; `pillar: true` marks the cluster's hub post.
		cluster: z.string().optional(),
		pillar: z.boolean().default(false),
		// Post Q&A → emits FAQPage JSON-LD (AI/LLM citation, not SERP snippets —
		// Google retired FAQ rich results May 2026). Author the SAME questions as a
		// visible section in the body so the schema mirrors on-page content.
		faqs: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
	}),
});

// A long-form section on a product page: paragraphs, then an optional list, then optional links.
export const guideSection = z.object({
	h: z.string(),
	p: z.array(z.string()).default([]),
	list: z.array(z.string()).optional(),
	links: z.array(z.object({ href: z.string(), label: z.string() })).optional(),
});

const features = defineCollection({
	loader: glob({ pattern: "**/*.json", base: "./src/content/features" }),
	schema: z.object({
		slug: z.string(),
		label: z.string(),
		icon: z.string(),
		eyebrow: z.string(),
		h1Parts: z.array(z.string()),
		lead: z.string(),
		stats: z.array(z.object({ value: z.string(), label: z.string() })),
		rows: z.array(
			z.object({
				eyebrow: z.string(),
				title: z.string(),
				lead: z.string(),
				bullets: z.array(z.string()),
				visual: z.string(),
			}),
		),
		faqs: z.array(z.object({ q: z.string(), a: z.string() })),
		// 17 Nov 2026 (docs/lucoze-buyer-ranking-plan.md): each feature page owns ONE buyer search.
		// seoTitle names it; guide is the long-form part a buyer reads before a demo.
		seoTitle: z.string().optional(),
		metaDescription: z.string().optional(),
		guide: z.array(guideSection).optional(),
	}),
});

const specialties = defineCollection({
	loader: glob({ pattern: "**/*.json", base: "./src/content/specialties" }),
	schema: z.object({
		slug: z.string(),
		label: z.string(),
		icon: z.string(),
		eyebrow: z.string(),
		h1Parts: z.array(z.string()),
		lead: z.string(),
		why: z.array(z.tuple([z.string(), z.string()])),
		plan: z.string(),
		price: z.string(),
		dashSpecialty: z.string(),
		// The search the page is titled for (18 Nov 2026), as on the feature pages. Without them the
		// title is "<label> management software" and the description is the lead cut at 160.
		seoTitle: z.string().max(60).optional(),
		metaDescription: z.string().max(160).optional(),
		// Longer-form, specialty-specific prose sections (added to de-thin the
		// template family). Each renders as a titled paragraph below the visual.
		detail: z.array(z.object({ title: z.string(), body: z.string() })).default([]),
		// Specialty-specific Q&A → renders on-page + as FAQPage schema.
		faqs: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
	}),
});

const locations = defineCollection({
	loader: glob({ pattern: "**/*.json", base: "./src/content/locations" }),
	schema: z.object({
		slug: z.string(),
		kind: z.enum(["state", "city"]),
		name: z.string(), // "West Bengal", "Kolkata"
		region: z.string().default(""), // for a city: its state
		metaTitle: z.string(),
		metaDescription: z.string(),
		eyebrow: z.string(),
		h1Parts: z.array(z.string()),
		lead: z.string(),
		intro: z.string(), // unique local framing paragraph
		points: z.array(z.tuple([z.string(), z.string()])), // why Lucoze here
		localContext: z.string(), // genuinely local paragraph (languages, schemes, cities)
		citiesServed: z.array(z.string()).default([]),
		nearby: z.array(z.string()).default([]), // slugs of neighbouring location pages to link
		faqs: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
	}),
});

const compare = defineCollection({
	loader: glob({ pattern: "**/*.json", base: "./src/content/compare" }),
	schema: z.object({
		slug: z.string(),
		competitor: z.string(), // "Practo Ray"
		metaTitle: z.string(),
		metaDescription: z.string(),
		eyebrow: z.string(),
		h1Parts: z.array(z.string()),
		lead: z.string(),
		intro: z.string(),
		// Lucoze-vs-competitor capability table. cells = [Lucoze, competitor].
		tableRows: z.array(
			z.object({
				label: z.string(),
				sub: z.string().optional(),
				cells: z.array(z.enum(["check", "cross", "partial", "na"])),
			}),
		),
		// Neutral, Lucoze-forward reasons to consider switching.
		points: z.array(z.tuple([z.string(), z.string()])),
		faqs: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
		comparedOn: z.string(), // e.g. "July 2026" — for the dated disclaimer
		relatedBlog: z.object({ href: z.string(), label: z.string() }).optional(),
	}),
});

export const collections = { blog, features, specialties, locations, compare };
