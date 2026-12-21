// Reads a GEDCOM published from RootsMagic and writes content/genealogy/persons/, one file per person.
// They're rewritten every run: RootsMagic is the master.
// Citations to the family papers (a source whose abbreviation is a scan folder name, such as
// scan26082602, or that has its address on scans.wabbitinc.com) are cited as that scan, with the citation's page.
// Any other source, such as a census, is cited by its name in RootsMagic.
//
//   node genealogy/bin/rootsmagic-import.mjs genealogy/staging/gedcoms/{file}.ged
import fs from "node:fs";
import path from "node:path";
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
// ---------- Existing files ----------
function readDir(folder) {
	const base = path.join(DIR, folder);
	if (!fs.existsSync(base)) return [];
	return fs.readdirSync(base).filter((f) => f.endsWith(".md") && f !== "example.md")
		.map((f) => ({ slug: f.slice(0, -3), data: matter(fs.readFileSync(path.join(base, f), "utf8")).data }));
}

// ---------- Main ----------
const file = process.argv[2];
if (!file) { console.error("Usage: node genealogy/bin/rootsmagic-import.mjs genealogy/staging/gedcoms/{file}.ged"); process.exit(1); }
const recs = parse(fs.readFileSync(file, "utf8"));
const byXref = Object.fromEntries(recs.filter((r) => r.xref).map((r) => [r.xref, r]));
const sourceOf = (x) => {
	const s = byXref[x];
	const abbr = clean(val(s, "ABBR") ?? val(s, "TITL") ?? x);
	const address = kids(kid(s, "_TMPLT"), "FIELD").map((f) => val(f, "VALUE") ?? "").join(" ").match(/wabbitinc\.com\/(?:scans\/)?(scan\d{8})\b/);
	if (address) return { abbr, scan: address[1] };
	return { abbr, scan: SCAN.test(abbr) ? abbr : SCAN.test(val(s, "REFN") ?? "") ? val(s, "REFN") : null };
};

const existingPeople = Object.fromEntries(readDir("persons").filter((p) => p.data.rootsmagic_uid).map((p) => [p.data.rootsmagic_uid, p.slug]));
const taken = new Set([...readDir("persons"), ...readDir("scanned")].map((f) => f.slug));
const unique = (s) => { let x = s, i = 2; while (taken.has(x)) x = `${s}-${i++}`; taken.add(x); return x; };

// Ancestry writes some ranges as "1917–1918", which isn't a GEDCOM date
const dateOf = (n) => val(n, "DATE")?.replace(/^(\d{4})\s*[–-]\s*(\d{4})$/, "FROM $1 TO $2") ?? null;

// People
const TAGS = { BIRT: "birth", CHR: "baptism", BAPM: "baptism", DEAT: "death", BURI: "burial", RESI: "residence", EVEN: "event" };
const people = {}, report = { living: [], unsourced: [] };
for (const r of recs.filter((r) => r.tag === "INDI")) {
	const names = kids(r, "NAME");
	const uid = val(r, "_UID") ?? r.xref;
	const facts = r.children.filter((c) => TAGS[c.tag]).map((c) => ({
		type: TAGS[c.tag], title: c.tag === "EVEN" ? clean(val(c, "TYPE")) || "Event" : undefined,
		date: dateOf(c), place: val(c, "PLAC"), cites: kids(c, "SOUR").map((s) => ({ s, fact: c })) }));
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

// The page of a citation, without empty parts such as "Image: ." or any that could give a Social Security number
const safePage = (page) => page.split(";").map((s) => s.trim().replace(/[\s.]+$/, "")).filter((s) => s && !/:$/.test(s) && !SSN.test(s) && !/social security number|ssn/i.test(s)).join("; ");
function cite({ s }) {
	const src = sourceOf(s.value), page = clean(val(s, "PAGE"));
	if (src.scan) return `${src.scan}${page ? " " + page.replace(/^(?:pages?|pp?\.)\s*/i, "p. ") : ""}`;
	const rest = safePage(page);
	return { source: src.abbr, ...(rest && { page: rest }) };
}
const same = (c) => JSON.stringify(c), distinct = (list) => [...new Map(list.map((c) => [same(c), c])).values()];
for (const p of Object.values(people)) {
	for (const f of p.facts) f.sources = distinct(f.cites.map(cite));
	for (const a of p.aka) a.sources = distinct(a.cites.map(cite));
	const cited = new Set([...p.facts, ...p.aka].flatMap((f) => f.sources).map(same));
	p.otherSources = [];
	for (const c of p.nameCites) { const k = cite(c); if (!cited.has(same(k))) { cited.add(same(k)); p.otherSources.push(k); } }
}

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
		const match = facts.find((g) => g.type === f.type && g.title === f.title && (g.date ?? null) === (f.date ?? null) && (g.place ?? null) === (f.place ?? null));
		const sources = f.sources;
		if (match) match.sources = distinct([...match.sources, ...sources]);
		else facts.push({ ...drop({ type: f.type, title: f.title, date: f.date, place: f.place }), sources });
	}
	const bornTo = families.find((f) => kids(f, "CHIL").some((c) => c.value === p.xref));
	const parents = bornTo ? ["HUSB", "WIFE"].map((t) => val(bornTo, t)).filter((x) => people[x]).map((x) => people[x].slug) : [];
	const marriages = families.filter((f) => (val(f, "HUSB") === p.xref) || (val(f, "WIFE") === p.xref && !people[val(f, "HUSB")])).flatMap((f) => {
		const spouse = people[val(f, val(f, "HUSB") === p.xref ? "WIFE" : "HUSB")];
		if (!spouse) return [];
		const m = kids(f, "MARR");
		if (!m.length) return [{ spouse: spouse.slug }];
		return m.map((e) => drop({ spouse: spouse.slug, date: dateOf(e), place: val(e, "PLAC"), sources: distinct(kids(e, "SOUR").map((s) => cite({ s }))) }));
	});
	// layout, permalink and title are for Eleventy
	const data = drop({ layout: "layouts/person.njk", permalink: `/Genealogy/persons/${p.slug}/`, title: plainName(p.name),
		rootsmagic_uid: p.uid, name: p.name, sex: p.sex, parents,
		also_known_as: p.aka.map((a) => drop({ name: a.name, type: a.type === "married" ? "married" : undefined, sources: a.sources })),
		facts, marriages, other_sources: p.otherSources });
	const body = p.notes.length ? `\n<!-- The person's note in RootsMagic, shown on their page under the name. Edit it in RootsMagic. -->\n\n${p.notes.join("\n\n")}\n` : "";
	write(path.join(DIR, "persons", `${p.slug}.md`), "# Made from the RootsMagic GEDCOM by genealogy/bin/rootsmagic-import.mjs.\n# Make changes in RootsMagic: this file is replaced by the next import.\n", data, body);
}

console.log(`People written: ${Object.keys(people).length}`);
if (report.unsourced.length) console.log(`Left out because RootsMagic gives no source for them:\n  ${report.unsourced.join("\n  ")}`);
if (report.living.length) console.log(`Left out as living: ${report.living.join(", ")}`);
