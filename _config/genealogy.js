// Reads the genealogy Markdown files and works out how they fit together:
// citations, families, conflicting dates and links between pages.
// There is no page layout here. That is in _includes/layouts/ and _includes/genealogy/.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import yaml from "js-yaml";

const DIR = "content/genealogy";
const MONTHS = { janv: "JAN", juil: "JUL", january: "JAN", february: "FEB", march: "MAR", april: "APR", june: "JUN", july: "JUL", august: "AUG", september: "SEP", october: "OCT", november: "NOV", december: "DEC" };

export const TYPES = { birth: "BIRT", baptism: "BAPM", death: "DEAT", burial: "BURI", residence: "RESI", event: "EVEN", marriage: "MARR" };
const LABELS = { BIRT: "Born", BAPM: "Baptized", DEAT: "Died", BURI: "Buried", RESI: "Lived in", MARR: "Married" };
// Things that happen once, so two different dates mean the sources disagree.
const ONCE = new Set(["BIRT", "BAPM", "DEAT", "BURI", "MARR"]);

// ---------- Small helpers ----------
export const plainName = (n) => String(n ?? "").replace(/\//g, "").replace(/\s+/g, " ").trim();
export const normDate = (d) => d == null || d === "" ? null
	: String(d).trim().replace(/[,.]/g, "").replace(/[A-Za-z]+/g, (w) => MONTHS[w.toLowerCase()] ?? w.toUpperCase()).replace(/\b0(\d)\b/g, "$1");
export const validDate = (d) => /^(?:(?:ABT|BEF|AFT|EST|CAL) )?(?:(?:\d{1,2} )?(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?\d{4}$|^FROM \d{4} TO \d{4}$/.test(d);
export const yearOf = (d) => Number(String(d ?? "").match(/\b\d{4}\b/)?.[0] ?? 0);
export const niceDate = (d) => String(d ?? "").replace(/^FROM (\d+) TO (\d+)$/, "$1–$2").replace(/^ABT /, "about ").replace(/^BEF /, "before ").replace(/^AFT /, "after ")
	.replace(/\b([A-Z])([A-Z]{2})\b/g, (_, a, b) => a + b.toLowerCase());
const citeKey = (c) => `${c.id}|${c.page ?? ""}`;
export const parseCite = (s) => { const m = String(s).trim().match(/^(\S+)\s*([\s\S]*)$/); return { id: m?.[1] ?? "", page: m?.[2] ?? "" }; };
const bodyCites = (body) => [...body.matchAll(/\[@([^\]]+)\]/g)].map((m) => parseCite(m[1]));
const humanize = (k) => { const s = k.replace(/_/g, " "); return s[0].toUpperCase() + s.slice(1); };

// Do two dates fit together? "Jun 1971" fits "22 Jun 1971", and "about 1851" fits 1849.
const APPROX_YEARS = 2;
export function datesAgree(a, b) {
	const [x, y] = [a, b].map((d) => normDate(String(d).replace(/^about /i, "ABT ")));
	if (!yearOf(x) || !yearOf(y)) return true;
	const exact = (d) => /^(\d{1,2} )?([A-Z]{3} )?\d{4}$/.test(d) && !/^ABT|^BEF|^AFT|^EST|^CAL/.test(d);
	if (exact(x) && exact(y)) {
		const p = x.split(" ").reverse(), q = y.split(" ").reverse(); // year, month, day
		return p.every((v, i) => q[i] === undefined || v === q[i]);
	}
	return Math.abs(yearOf(x) - yearOf(y)) <= APPROX_YEARS;
}
const firstPart = (p) => String(p).split(",")[0].trim().toLowerCase();
const words = (p) => String(p).toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3);

// The same date means the same fact, so the sources are joined.
// A bare year folds into a full date in that year.
export function mergeFacts(list) {
	const result = [];
	const sorted = [...list].sort((a, b) => (b.preferred ? 1 : 0) - (a.preferred ? 1 : 0));
	for (const f of sorted) {
		const match = result.find((r) => r.tag === f.tag && r.title === f.title && (ONCE.has(f.tag) || r.place === f.place) &&
			(r.date === f.date || (ONCE.has(f.tag) && /^\d{4}$/.test(f.date ?? "") && yearOf(r.date) === Number(f.date))));
		if (!match) { result.push({ ...f, cites: [...f.cites], otherPlaces: [] }); continue; }
		for (const c of f.cites) if (!match.cites.some((x) => citeKey(x) === citeKey(c))) match.cites.push(c);
		if (!match.place) match.place = f.place;
		else if (f.place && f.place !== match.place && f.local) match.otherPlaces.push({ place: f.place, cites: f.cites });
	}
	return result;
}

// ---------- Reading files ----------
function readFolder(root, folder, includeDrafts) {
	const base = path.join(root, DIR, folder);
	if (!fs.existsSync(base)) return [];
	const files = [];
	for (const e of fs.readdirSync(base, { withFileTypes: true })) {
		if (e.isFile() && e.name.endsWith(".md")) files.push({ slug: e.name.slice(0, -3), file: path.join(base, e.name) });
		else if (e.isDirectory() && fs.existsSync(path.join(base, e.name, "index.md"))) files.push({ slug: e.name, file: path.join(base, e.name, "index.md"), dir: path.join(base, e.name) });
	}
	return files.map((f) => {
		const { data, content } = matter(fs.readFileSync(f.file, "utf8"));
		return { ...f, data, body: content.trim(), id: data.id ?? f.slug, input: "./" + path.relative(root, f.file).split(path.sep).join("/") };
	}).filter((f) => includeDrafts || !f.data.draft);
}

export function load({ root = process.cwd(), includeDrafts = false } = {}) {
	const archiveFile = path.join(root, DIR, "archives.yml");
	const ancestryFile = path.join(root, "_data/ancestry.json");
	return {
		persons: readFolder(root, "persons", includeDrafts),
		scanned: readFolder(root, "scanned", includeDrafts),
		records: readFolder(root, "public-source", includeDrafts),
		archives: fs.existsSync(archiveFile) ? yaml.load(fs.readFileSync(archiveFile, "utf8")) : {},
		ancestry: fs.existsSync(ancestryFile) ? JSON.parse(fs.readFileSync(ancestryFile, "utf8")) : { people: {}, families: [] },
	};
}

// ---------- Putting it together ----------
export function buildModel({ persons, scanned, records, archives, ancestry }) {
	const errors = [];
	const sources = {}, people = {}, byInput = {};

	const addSource = (s) => {
		if (sources[s.id]) errors.push(`Two sources are both called "${s.id}"`);
		sources[s.id] = s;
	};
	for (const f of scanned) {
		const d = f.data, read = (n) => f.dir && fs.existsSync(path.join(f.dir, n)) ? fs.readFileSync(path.join(f.dir, n), "utf8") : null;
		addSource({ id: f.id, type: "scanned", title: d.title, author: d.author, note: d.source_note, url: d.permalink === false ? null : `/scans/${f.slug}/`,
			transcription: read("transcription.md"), images: read("images.html"), listed: d.people ?? [], body: f.body, input: f.input });
	}
	for (const f of records) {
		const d = f.data, archive = archives[d.collection];
		if (!archive) errors.push(`${f.slug}: collection "${d.collection}" is not in archives.yml`);
		const bits = Object.entries(d.citation ?? {}).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`);
		addSource({ id: f.id, type: "public", title: d.title, url: `/Genealogy/public-source/${f.slug}/`, externalUrl: d.url, kind: archive?.kind ?? "record", collection: archive?.title,
			archiveNote: archive?.note, citation: [archive?.archive, archive?.series, ...bits].filter(Boolean).join(", "),
			archive: archive?.archive, series: archive?.series, details: Object.entries(d.citation ?? {}).map(([k, v]) => ({ label: humanize(k), value: v })),
			recordDate: d.record_date == null ? null : String(d.record_date), place: d.place, listed: d.people ?? [], body: f.body, input: f.input });
	}

	// `disregard` always needs a reason, and has to be about something the record says
	const checkReason = (reason, who, what) => { if (typeof reason !== "string" || !reason.trim()) errors.push(`${who}: say why ${what} is disregarded`); };
	for (const s of Object.values(sources)) for (const e of s.listed) if (e?.disregard !== undefined) {
		const who = `${s.id}, ${e.person ?? e.name}`;
		if (!e.disregard || typeof e.disregard !== "object") { errors.push(`${who}: list the fields to disregard, each with a reason`); continue; }
		for (const [field, reason] of Object.entries(e.disregard)) {
			if (e[field] == null || field === "disregard") errors.push(`${who}: can't disregard "${field}", which isn't listed for this person`);
			checkReason(reason, who, `"${field}"`);
		}
	}

	const checkCite = (c, who) => { if (!sources[c.id]) errors.push(`${who}: unknown source "${c.id}"`); return c; };
	const localFact = (f, who) => {
		const date = normDate(f.date);
		if (date && !validDate(date)) errors.push(`${who}: can't read the date "${f.date}"`);
		if (!TYPES[f.type]) errors.push(`${who}: unknown fact type "${f.type}"`);
		if (f.type === "event" && !f.title) errors.push(`${who}: an event needs a title`);
		if (!f.sources?.length) errors.push(`${who}: a ${f.type} has no source`);
		if ("disregard" in f) { checkReason(f.disregard, who, `a ${f.type}`); (f.sources ?? []).forEach((s) => checkCite(parseCite(s), who)); return null; }
		return { tag: TYPES[f.type], title: f.title, date, place: f.place ?? null, sort: f.sort, preferred: !!f.preferred, local: true,
			cites: (f.sources ?? []).map((s) => checkCite(parseCite(s), who)) };
	};

	// People with a Markdown file
	const byAncestry = {};
	for (const f of persons) {
		const d = f.data, who = f.slug;
		if (d.id && d.id !== f.slug && !d.draft) errors.push(`${who}: the id "${d.id}" doesn't match the file name`);
		if (people[f.id]) errors.push(`Two people are both called "${f.id}"`);
		const a = d.ancestry_id ? ancestry.people[d.ancestry_id] : null;
		if (d.ancestry_id && !a) errors.push(`${who}: ${d.ancestry_id} isn't in the imported data. Run the import again.`);
		if (d.ancestry_id) byAncestry[d.ancestry_id] = f.id;
		const local = (d.facts ?? []).map((x) => localFact(x, who)).filter(Boolean);
		people[f.id] = { id: f.id, url: `/Genealogy/persons/${f.slug}/`, name: d.name, plain: plainName(d.name), nickname: d.nickname, sex: d.sex, ancestryId: d.ancestry_id,
			data: d, input: f.input, localFacts: local, facts: mergeFacts([...(a?.facts ?? []), ...local]),
			extraCites: (a?.sources ?? []).map((id) => ({ id, page: "" })), otherTrees: !!a?.otherTrees,
			questioned: Object.fromEntries((d.questioned_sources ?? []).map((q) => { checkCite({ id: q.source }, who); return [q.source, q.reason]; })),
			aka: (d.also_known_as ?? []).map((x) => ({ name: x.name, plain: plainName(x.name), type: x.type, cites: (x.sources ?? []).map((s) => checkCite(parseCite(s), who)) })) };
	}

	// A reference can be a person file, an Ancestry ID, or simply a name.
	const key = (r) => byAncestry[r] ?? r;
	const bare = {};
	function ref(r, who = "") {
		const k = key(r), p = people[k], a = ancestry.people[k];
		if (!p && !a) {
			if (/\s/.test(String(r))) return (bare[r] ??= { key: r, name: r, plain: plainName(r) });
			errors.push(`${who}: unknown person "${r}"`); return null;
		}
		const facts = p?.facts ?? a.facts, date = (t) => facts.find((f) => f.tag === t)?.date;
		const y = (d) => d ? (/^ABT/.test(d) ? "about " : "") + (yearOf(d) || "?") : "?";
		const b = date("BIRT"), dd = date("DEAT");
		return { key: k, name: p?.name ?? a.name, plain: plainName(p?.name ?? a.name), sex: p?.sex ?? a.sex, url: p?.url, born: b, died: dd, years: b || dd ? `${y(b)}–${y(dd)}` : "" };
	}

	// Families
	const families = new Map(), famKey = (a, b) => [a, b].sort().join("+");
	for (const f of ancestry.families) {
		const h = f.husband && key(f.husband), w = f.wife && key(f.wife);
		families.set(famKey(h, w), { husband: h, wife: w, children: f.children.map(key), ancestryFacts: f.facts, localFacts: [] });
	}
	for (const p of Object.values(people)) for (const m of p.data.marriages ?? []) {
		const s = key(m.spouse); ref(s, p.id);
		const k = famKey(p.id, s);
		if (!families.has(k)) families.set(k, { husband: p.sex === "F" ? s : p.id, wife: p.sex === "F" ? p.id : s, children: [], ancestryFacts: [], localFacts: [] });
		const fact = localFact({ ...m, type: "marriage" }, p.id);
		if (fact) families.get(k).localFacts.push(fact);
	}
	for (const p of Object.values(people)) if (p.data.parents) {
		const pair = p.data.parents.map(key); pair.forEach((x) => ref(x, p.id));
		const k = famKey(pair[0], pair[1]);
		if (!families.has(k)) {
			const firstIsWife = (people[pair[0]]?.sex ?? ancestry.people[pair[0]]?.sex) === "F";
			families.set(k, { husband: pair[firstIsWife ? 1 : 0], wife: pair[firstIsWife ? 0 : 1], children: [], ancestryFacts: [], localFacts: [] });
		}
		const fam = families.get(k);
		if (!fam.children.includes(p.id)) fam.children.push(p.id);
	}
	for (const f of families.values()) f.facts = mergeFacts([...f.ancestryFacts, ...f.localFacts]);

	// Numbered citations, in the order they appear on the page
	const usedFor = {};
	function numberer() {
		const list = [], numbers = {};
		const add = (c) => { const k = citeKey(c); if (!numbers[k]) { list.push(c); numbers[k] = list.length; } return numbers[k]; };
		return { list, numbers, add, addAll: (cs) => cs.map(add) };
	}
	const sourceList = (n, questioned = {}) => n.list.map((c, i) => ({ n: i + 1, page: c.page, source: sources[c.id], questioned: questioned[c.id] })).filter((x) => x.source);

	// Where the sources disagree: between facts, and between a fact and what a public record says
	function findDiscrepancies(p, marriages, n) {
		const found = [];
		const says = Object.values(sources).filter((s) => s.type === "public" && !p.questioned[s.id]).flatMap((s) =>
			s.listed.filter((e) => e.person === p.id || (e.ancestry_id && byAncestry[e.ancestry_id] === p.id)).map((e) => ({ id: s.id, e })));
		const compare = (about, label, facts, part, field, same, sameAsRecord) => {
			const values = [];
			const add = (text, cites, agree) => {
				const v = values.find((x) => agree(x.text, text));
				if (!v) values.push({ text, cites: [...cites] });
				else for (const c of cites) if (!v.cites.some((x) => citeKey(x) === citeKey(c))) v.cites.push(c);
			};
			for (const f of facts) if (f[part]) add(f[part], f.cites, same);
			if (part === "place") for (const f of facts) for (const o of f.otherPlaces) add(o.place, o.cites, same);
			if (!values.length) return;
			const known = values.map((v) => v.text);
			for (const { id, e } of field ? says : []) if (e[field] && !known.some((k) => sameAsRecord(k, e[field]))) {
				// The tree may cite this record for a value the record doesn't give
				values.forEach((v) => { if (known.includes(v.text)) v.cites = v.cites.filter((c) => c.id !== id); });
				if (e.disregard?.[field]) continue;
				add(String(e[field]), [{ id, page: "" }], (a, b) => a === b);
			}
			if (values.length > 1) found.push({ about, label, values: values.map((v) => ({ text: part === "date" ? niceDate(v.text) : v.text, numbers: n.addAll(v.cites.filter((c) => !p.questioned[c.id])) })) });
		};
		const samePlace = (a, b) => firstPart(a) === firstPart(b), sharesWord = (a, b) => words(b).some((w) => words(a).includes(w));
		for (const [tag, date, place, dateField, placeField] of [["BIRT", "Date of birth", "Place of birth", "born", "birthplace"], ["BAPM", "Date of baptism", "Place of baptism", "baptized"], ["DEAT", "Date of death", "Place of death", "died", "death_place"], ["BURI", "Date of burial", "Place of burial"]]) {
			const facts = p.facts.filter((f) => f.tag === tag);
			compare(tag, date, facts, "date", dateField, datesAgree, datesAgree);
			compare(tag, place, facts, "place", placeField, samePlace, sharesWord);
		}
		for (const f of marriages) {
			const spouse = ref(f.husband === p.id ? f.wife : f.husband, p.id)?.plain;
			compare(f, `Marriage to ${spouse}`, f.facts, "date", null, datesAgree);
			compare(f, `Place of marriage to ${spouse}`, f.facts, "place", null, samePlace);
		}
		return found;
	}

	for (const p of Object.values(people)) {
		const n = numberer();
		p.aka.forEach((a) => { a.numbers = n.addAll(a.cites); });
		const note = (c, label) => { const u = ((usedFor[c.id] ??= {})[p.id] ??= []); if (!u.includes(label)) u.push(label); };
		const view = (f) => ({ ...f, when: niceDate(f.date), numbers: n.addAll(f.cites), otherPlaces: f.otherPlaces.map((o) => ({ ...o, numbers: n.addAll(o.cites) })) });
		const row = (label, facts, order, extra = {}) => {
			facts.forEach((f) => [...f.cites, ...f.otherPlaces.flatMap((o) => o.cites)].forEach((c) => note(c, label.toLowerCase())));
			return { label, order, main: null, facts, ...extra };
		};
		const rows = [];
		for (const t of ["BIRT", "BAPM", "DEAT", "BURI"]) {
			const fs_ = p.facts.filter((f) => f.tag === t);
			if (fs_.length) rows.push(row(LABELS[t], fs_, { BIRT: 0, DEAT: 9998, BURI: 9999 }[t] ?? yearOf(fs_[0].date)));
		}
		for (const f of p.facts.filter((f) => !ONCE.has(f.tag))) rows.push(row(f.title ?? LABELS[f.tag], [f], f.sort ?? (yearOf(f.date) || 9000)));
		const mine = [...families.values()].filter((f) => f.husband === p.id || f.wife === p.id);
		for (const f of mine) if (f.facts.length) {
			const spouse = ref(f.husband === p.id ? f.wife : f.husband, p.id);
			rows.push(row("Married", f.facts, (yearOf(f.facts[0].date) || 9000) - 0.5, { person: spouse, about: f }));
		}
		rows.sort((a, b) => a.order - b.order);
		p.rows = rows.map((r) => { const v = r.facts.map(view); return { label: r.label, person: r.person, main: v[0], about: r.about ?? r.facts[0].tag }; });
		const bornTo = [...families.values()].find((f) => f.children.includes(p.id));
		p.family = {
			parents: bornTo ? [bornTo.husband, bornTo.wife].filter(Boolean).map((x) => ref(x, p.id)).filter(Boolean) : [],
			marriages: mine.map((f) => ({ spouse: ref(f.husband === p.id ? f.wife : f.husband, p.id), children: f.children.map((c) => ref(c, p.id)).filter(Boolean).sort((a, b) => yearOf(a.born) - yearOf(b.born)) })),
		};
		p.extraCites.forEach((c) => { if (!n.list.some((x) => x.id === c.id)) n.add(checkCite(c, p.id)); });
		n.list.forEach((c) => { (usedFor[c.id] ??= {})[p.id] ??= []; });
		p.discrepancies = findDiscrepancies(p, mine, n);
		p.rows.forEach((r) => { r.disagree = p.discrepancies.some((d) => d.about === r.about); });
		p.born = niceDate(p.facts.find((f) => f.tag === "BIRT")?.date);
		p.died = niceDate(p.facts.find((f) => f.tag === "DEAT")?.date);
		p.sources = sourceList(n, p.questioned);
	}

	const SKIP = new Set(["person", "name", "ancestry_id", "ancestry_record", "note", "disregard"]);
	for (const s of Object.values(sources)) {
		const n = numberer();
		bodyCites(s.body).forEach((c) => n.add(checkCite(c, s.id)));
		s.sources = sourceList(n);
		byInput[s.input] = { numbers: n.numbers };
		s.people = s.listed.map((x) => {
			const e = typeof x === "string" ? { person: x } : x;
			const known = e.person ?? (byAncestry[e.ancestry_id] || null);
			const r = known ? ref(known, s.id) : { plain: plainName(e.name) };
			return { ref: r, note: e.note, fields: Object.entries(e).filter(([k, v]) => !SKIP.has(k) && v != null && v !== "").map(([k, v]) => ({ label: humanize(k), disregarded: e.disregard?.[k], value: v instanceof Date ? v.toISOString().slice(0, 10) : v })) };
		});
		s.usedBy = Object.entries(usedFor[s.id] ?? {}).map(([id, labels]) => ({ ref: ref(id), labels }));
	}

	return { people, sources, families: [...families.values()], byInput, errors: [...new Set(errors)], ref,
		peopleList: Object.values(people).sort((a, b) => yearOf(a.born) - yearOf(b.born)),
		recordList: Object.values(sources).filter((s) => s.type === "public").sort((a, b) => (yearOf(a.recordDate) || 9999) - (yearOf(b.recordDate) || 9999) || a.title.localeCompare(b.title)) };
}

// Turns [@scan26082601 p. 12] in Markdown into a numbered link.
export function citationPlugin(md) {
	md.inline.ruler.before("link", "genealogy_citation", (state, silent) => {
		const m = state.src.slice(state.pos).match(/^\[@([^\]]+)\]/);
		const n = m && state.env?.genealogy?.byInput[state.env.page?.inputPath]?.numbers[citeKey(parseCite(m[1]))];
		if (!n) return false;
		if (!silent) {
			state.pending = state.pending.trimEnd();
			state.push("html_inline", "", 0).content = `<sup class="cite"><a href="#source-${n}">[${n}]</a></sup>`;
		}
		state.pos += m[0].length;
		return true;
	});
}
