// Reads a GEDCOM published from RootsMagic and writes the genealogy Markdown files:
//   content/genealogy/persons/       one file per person. Rewritten every run: RootsMagic is the master.
//   content/genealogy/public-source/ one file per public record (census page, index entry...).
//                                    Only new ones are written, so your notes and `disregard`s are kept.
// Citations to the family papers (a source whose abbreviation is a scan folder name, such as
// scan26082602) are cited as that scan, with the citation's page.
//
//   node tools/genealogy/rootsmagic-import.mjs gedcoms/{file}.ged
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import matter from "gray-matter";
import yaml from "js-yaml";

const DIR = "content/genealogy";
const LIVING_YEARS = 100;   // No death or burial, and born less than this long ago: treated as living
const SCAN = /^scan\d{8}$/;
const SSN = /\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/;

// ---------- GEDCOM ----------
function parse(text) {
	const root = { children: [] }, stack = [root];
	for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
		const m = raw.match(/^\s*(\d+)\s+(@[^@]+@\s+)?(\S+)(?: (.*))?$/);
		if (!m) continue;
		const level = +m[1], node = { xref: m[2]?.trim(), tag: m[3], value: m[4] ?? "", children: [] };
		if (node.tag === "CONC" || node.tag === "CONT") { if (stack[level]) stack[level].value += (node.tag === "CONT" ? "\n" : "") + node.value; continue; }
		stack.length = level + 1;
		stack[level].children.push(node);
		stack[level + 1] = node;
	}
	return root.children;
}
const kid = (n, t) => n?.children.find((c) => c.tag === t);
const kids = (n, t) => n?.children.filter((c) => c.tag === t) ?? [];
const val = (n, t) => kid(n, t)?.value?.trim() || null;
const clean = (s) => String(s ?? "").replace(/<line\s*\/>/g, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const plainName = (n) => String(n ?? "").replace(/\//g, "").replace(/\s+/g, " ").trim();
const slugify = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const yearOf = (d) => Number(String(d ?? "").match(/\b\d{4}\b/)?.[0] ?? 0);
const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);

// "Birth date:  abt 1850Birth place:  CanadaResidence date:  1910..." -> fields
const FIELD = { "Birth date": "born", "Birth place": "birthplace", "Death date": "died", "Death place": "death_place",
	"Residence place": "residence", "Residence date": null, "Arrival date": "arrived", "Arrival place": "arrival_place",
	"Marriage date": "married", "Marriage place": "marriage_place", "Name": "name_in_record", "Baptism date": "baptized" };
function recordFields(text) {
	const parts = clean(text).split(/([A-Z][a-z]+(?: [a-z]+)?):\s+/);
	const out = {};
	for (let i = 1; i < parts.length; i += 2) {
		const label = parts[i], value = (parts[i + 1] ?? "").trim();
		if (!value || SSN.test(value) || /social security/i.test(label)) continue;
		if (label === "Birth" || label === "Death") {   // Find a Grave: "abt 1877 in California"
			const [d, p] = value.split(/ in (.+)/);
			const [df, pf] = label === "Birth" ? ["born", "birthplace"] : ["died", "death_place"];
			if (d) out[df] = d.trim(); if (p) out[pf] = p.trim();
			continue;
		}
		const key = label in FIELD ? FIELD[label] : label.toLowerCase().replace(/ /g, "_");
		if (key) out[key] ??= value;
	}
	return out;
}
// "Year: 1880; Census Place: ...; Roll: T9_85; Page: 77" -> { year, place, citation }
function pageFields(page) {
	const out = { citation: {}, detail: [] };
	for (const seg of String(page ?? "").split(";").map((s) => s.trim().replace(/\.$/, "")).filter(Boolean)) {
		const m = seg.match(/^([A-Za-z][A-Za-z ]*?):\s*(.*)$/);
		if (m && (SSN.test(m[2]) || /social security/i.test(m[1]))) continue;
		if (!m) { if (!SSN.test(seg)) out.detail.push(seg); continue; }
		const [, label, value] = m;
		if (!value) continue;
		if (label === "Year") out.year = value;
		else if (label === "Census Place") out.place = value;
		else if (label !== "Image") out.citation[label.toLowerCase().replace(/ /g, "_")] = value;
	}
	if (out.detail.length) out.citation.detail = out.detail.join("; ");
	return out;
}

// ---------- Existing files ----------
function readDir(folder) {
	const base = path.join(DIR, folder);
	if (!fs.existsSync(base)) return [];
	return fs.readdirSync(base).filter((f) => f.endsWith(".md") && f !== "example.md")
		.map((f) => ({ slug: f.slice(0, -3), data: matter(fs.readFileSync(path.join(base, f), "utf8")).data }));
}

// ---------- Main ----------
const file = process.argv[2];
if (!file) { console.error("Usage: node tools/genealogy/rootsmagic-import.mjs gedcoms/{file}.ged"); process.exit(1); }
const recs = parse(fs.readFileSync(file, "utf8"));
const byXref = Object.fromEntries(recs.filter((r) => r.xref).map((r) => [r.xref, r]));
const sourceOf = (x) => {
	const s = byXref[x];
	const abbr = clean(val(s, "ABBR") ?? val(s, "TITL") ?? x);
	return { abbr, scan: SCAN.test(abbr) ? abbr : SCAN.test(val(s, "REFN") ?? "") ? val(s, "REFN") : null };
};

const existingPeople = Object.fromEntries(readDir("persons").filter((p) => p.data.rootsmagic_uid).map((p) => [p.data.rootsmagic_uid, p.slug]));
const existingRecords = Object.fromEntries(readDir("public-source").filter((r) => r.data.rootsmagic_citation).map((r) => [r.data.rootsmagic_citation, r.slug]));
const taken = new Set([...readDir("persons"), ...readDir("public-source"), ...readDir("scanned")].map((f) => f.slug));
const unique = (s) => { let x = s, i = 2; while (taken.has(x)) x = `${s}-${i++}`; taken.add(x); return x; };

// People
const TAGS = { BIRT: "birth", CHR: "baptism", BAPM: "baptism", DEAT: "death", BURI: "burial", RESI: "residence", EVEN: "event" };
const people = {}, report = { living: [], unsourced: [], newRecords: [], keptRecords: [], archives: [] };
for (const r of recs.filter((r) => r.tag === "INDI")) {
	const names = kids(r, "NAME");
	const uid = val(r, "_UID") ?? r.xref;
	const facts = r.children.filter((c) => TAGS[c.tag]).map((c) => ({
		type: TAGS[c.tag], title: c.tag === "EVEN" ? clean(val(c, "TYPE")) || "Event" : undefined,
		date: val(c, "DATE"), place: val(c, "PLAC"), cites: kids(c, "SOUR").map((s) => ({ s, fact: c })) }));
	const born = facts.find((f) => f.type === "birth")?.date;
	const dead = facts.some((f) => f.type === "death" || f.type === "burial");
	const p = { xref: r.xref, uid, name: names[0]?.value ?? "Unknown", sex: val(r, "SEX"), facts,
		aka: names.slice(1).map((n) => ({ name: n.value, type: val(n, "TYPE")?.toLowerCase(), cites: kids(n, "SOUR").map((s) => ({ s })) })),
		nameCites: kids(names[0], "SOUR").map((s) => ({ s })),
		notes: kids(r, "NOTE").map((n) => (n.value.startsWith("@") ? byXref[n.value.trim()]?.value ?? "" : n.value)
			.replace(/<line\s*\/>/g, "\n").replace(/<[^>]+>/g, "").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n")).filter(Boolean),
		living: !dead && (!yearOf(born) || yearOf(born) > new Date().getFullYear() - LIVING_YEARS) };
	if (p.living) { report.living.push(plainName(p.name)); continue; }
	const given = plainName(p.name.split("/")[0]).split(" ")[0], surname = p.name.split("/")[1] ?? "";
	p.slug = existingPeople[uid] ?? unique(slugify(`${given} ${surname} ${yearOf(born) || "unknown"}`));
	people[r.xref] = p;
}

// Records: one per collection and page. A citation with no page is one record per person.
const records = new Map();
function cite({ s, fact }, p) {
	const src = sourceOf(s.value), page = clean(val(s, "PAGE"));
	if (src.scan) return `${src.scan}${page ? " " + page : ""}`;
	const key = hash(`${src.abbr}|${page.replace(/Image:[^;]*;?/, "").replace(/[ .]+$/, "") || p.uid}`);
	let rec = records.get(key);
	if (!rec) records.set(key, rec = { key, abbr: src.abbr, page, people: new Map(), facts: [], urls: new Set() });
	const data = kid(kid(s, "DATA"), "TEXT")?.value;
	const entry = rec.people.get(p.xref) ?? {};
	rec.people.set(p.xref, { ...recordFields(data), ...entry });
	if (fact) rec.facts.push({ tag: fact.tag, date: val(fact, "DATE"), place: val(fact, "PLAC") });
	for (const w of kids(s, "_WEBTAG")) { const u = val(w, "URL"); if (u && !/ancestry\.com/i.test(u)) rec.urls.add(u); }
	return key;
}
for (const p of Object.values(people)) {
	for (const f of p.facts) f.sources = [...new Set(f.cites.map((c) => cite(c, p)))];
	for (const a of p.aka) a.sources = [...new Set(a.cites.map((c) => cite(c, p)))];
	const cited = new Set([...p.facts, ...p.aka].flatMap((f) => f.sources));
	p.otherSources = [];
	for (const c of p.nameCites) { const k = cite(c, p); if (!cited.has(k) && !p.otherSources.includes(k)) p.otherSources.push(k); }
}

// Name each record's file
const archives = fs.existsSync(path.join(DIR, "archives.yml")) ? yaml.load(fs.readFileSync(path.join(DIR, "archives.yml"), "utf8")) ?? {} : {};
for (const rec of records.values()) {
	const pf = pageFields(rec.page), who = [...rec.people.keys()].map((x) => people[x]);
	rec.year = pf.year ?? (yearOf(rec.abbr) && /census/i.test(rec.abbr) ? String(yearOf(rec.abbr)) : null);
	// What the record is about: a death index is about the death, and so on
	const about = /death|grave|burial|cemetery|obituar/i.test(rec.abbr) ? ["DEAT", "BURI"] : /birth/i.test(rec.abbr) ? ["BIRT"] : /church|baptism|drouin/i.test(rec.abbr) ? ["BAPM", "CHR"] : /marriage/i.test(rec.abbr) ? ["MARR"] : [];
	const main = rec.facts.find((f) => about.includes(f.tag)) ?? (new Set(rec.facts.map((f) => f.tag)).size === 1 ? rec.facts[0] : null);
	rec.place = pf.place ?? (rec.year ? rec.facts.find((f) => f.place && yearOf(f.date) === Number(rec.year))?.place : main?.place) ?? null;
	rec.citation = pf.citation;
	const census = /census/i.test(rec.abbr) && rec.year;
	if (census) {
		const surnames = [...new Set(who.flatMap((p) => slugify(p.name.split("/")[1] ?? "").split("-")))].join("-");
		rec.title = `${rec.year} Census, ${rec.place ?? rec.abbr}`;
		rec.slugBase = `census-${rec.year}-${slugify(String(rec.place ?? "").split(",")[0])}-${surnames}`;
	} else {
		const names = who.map((p) => plainName(p.name)).join(", ");
		const short = rec.abbr.replace(/\bU\.S\.,\s*/g, "").replace(/®/g, "").replace(/,?\s*\d{4}s?-(\d{4}|Current)/g, "").trim();
		rec.title = `${short}, ${names}`;
		rec.slugBase = `${slugify(short)}-${slugify(names)}`;
		rec.year ??= main?.date ?? null;
	}
	const base = rec.slugBase.replace(/-+$/, ""), pageSlug = rec.citation.page ? `${base}-p${slugify(rec.citation.page)}` : null;
	rec.slug = existingRecords[rec.key] ?? unique(taken.has(base) && pageSlug ? pageSlug : base);
	if (!(rec.abbr in archives)) { archives[rec.abbr] = { title: rec.abbr, kind: "record", todo: "Say who holds the original." }; report.archives.push(rec.abbr); }
}
const slugOfCite = (c) => records.get(c)?.slug ?? c;

// ---------- Write ----------
const dump = (o) => yaml.dump(o, { lineWidth: -1, noRefs: true });
const write = (f, header, data, body = "") => fs.writeFileSync(f, `---\n${header}${dump(data)}---\n${body}`);
const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && !v.length)));

const families = recs.filter((r) => r.tag === "FAM");
fs.mkdirSync(path.join(DIR, "persons"), { recursive: true });
for (const p of Object.values(people)) {
	const facts = [];
	for (const f of p.facts) {
		if (!f.sources.length) { report.unsourced.push(`${plainName(p.name)}: ${f.title ?? f.type} ${f.date ?? ""} ${f.place ?? ""}`.trim()); continue; }
		const same = facts.find((g) => g.type === f.type && g.title === f.title && (g.date ?? null) === (f.date ?? null) && (g.place ?? null) === (f.place ?? null));
		const sources = f.sources.map(slugOfCite);
		if (same) { for (const s of sources) if (!same.sources.includes(s)) same.sources.push(s); }
		else facts.push({ ...drop({ type: f.type, title: f.title, date: f.date, place: f.place }), sources });
	}
	const bornTo = families.find((f) => kids(f, "CHIL").some((c) => c.value === p.xref));
	const parents = bornTo ? ["HUSB", "WIFE"].map((t) => val(bornTo, t)).filter((x) => people[x]).map((x) => people[x].slug) : [];
	const marriages = families.filter((f) => (val(f, "HUSB") === p.xref) || (val(f, "WIFE") === p.xref && !people[val(f, "HUSB")])).flatMap((f) => {
		const spouse = people[val(f, val(f, "HUSB") === p.xref ? "WIFE" : "HUSB")];
		if (!spouse) return [];
		const m = kids(f, "MARR");
		if (!m.length) return [{ spouse: spouse.slug }];
		return m.map((e) => drop({ spouse: spouse.slug, date: val(e, "DATE"), place: val(e, "PLAC"), sources: kids(e, "SOUR").map((s) => slugOfCite(cite({ s, fact: e }, p))) }));
	});
	const data = drop({ rootsmagic_uid: p.uid, name: p.name, sex: p.sex, parents,
		also_known_as: p.aka.map((a) => drop({ name: a.name, type: a.type === "married" ? "married" : undefined, sources: a.sources.map(slugOfCite) })),
		facts, marriages, other_sources: p.otherSources.map(slugOfCite) });
	const body = p.notes.length ? `\n<!-- The person's note in RootsMagic, shown on their page under the name. Edit it in RootsMagic. -->\n\n${p.notes.join("\n\n")}\n` : "";
	write(path.join(DIR, "persons", `${p.slug}.md`), "# Made from the RootsMagic GEDCOM by tools/genealogy/rootsmagic-import.mjs.\n# Make changes in RootsMagic: this file is replaced by the next import.\n", data, body);
}

fs.mkdirSync(path.join(DIR, "public-source"), { recursive: true });
for (const rec of records.values()) {
	if (existingRecords[rec.key]) { report.keptRecords.push(rec.slug); continue; }
	const data = drop({ title: rec.title, collection: rec.abbr, record_date: rec.year, place: rec.place, url: [...rec.urls][0],
		citation: Object.keys(rec.citation).length ? rec.citation : undefined,
		people: [...rec.people].map(([x, fields]) => ({ person: people[x].slug, ...fields })),
		rootsmagic_citation: rec.key });
	write(path.join(DIR, "public-source", `${rec.slug}.md`), "# Made from the RootsMagic GEDCOM. The import never changes this file once it exists,\n# so it's safe to add notes and `disregard`s.\n", data);
	report.newRecords.push(rec.slug);
}
if (report.archives.length) fs.writeFileSync(path.join(DIR, "archives.yml"), (fs.existsSync(path.join(DIR, "archives.yml")) ? "" : "# Who holds the originals behind each collection, keyed by the source's abbreviation in RootsMagic.\n") + yaml.dump(archives, { lineWidth: -1 }));

console.log(`People written: ${Object.keys(people).length}`);
console.log(`Public sources: ${report.newRecords.length} new, ${report.keptRecords.length} kept as they were`);
for (const s of report.newRecords) console.log(`  new  ${s}`);
if (report.unsourced.length) console.log(`Left out because RootsMagic gives no source for them:\n  ${report.unsourced.join("\n  ")}`);
if (report.living.length) console.log(`Left out as living: ${report.living.join(", ")}`);
if (report.archives.length) console.log(`Added to archives.yml, still to fill in:\n  ${report.archives.join("\n  ")}`);
