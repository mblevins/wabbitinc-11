// Turns the entries marked `include: yes` in a scan's facts file, genealogy/facts/facts-{number}.yml,
// into a small GEDCOM to import into RootsMagic. The facts file is the only thing it reads.
//
// People already in RootsMagic are written with their name, sex and RootsMagic ID, to be merged with
// the existing person after importing. The source and citations are laid out the way RootsMagic 12
// exports ones made with its "Ancestry Record" source template.
//
//   node genealogy/bin/facts-to-gedcom.mjs scan26082601            writes genealogy/staging/gedcoms/scan26082601-import.ged
//   node genealogy/bin/facts-to-gedcom.mjs scan26082601 --imported  once it's in RootsMagic: marks those entries imported
import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

const [scan, flag] = process.argv.slice(2);
if (!/^scan\d{8}$/.test(scan ?? "")) { console.error("Usage: node genealogy/bin/facts-to-gedcom.mjs scan{date}{number} [--imported]"); process.exit(1); }
const factsFile = path.join("genealogy/facts", `${scan.replace("scan", "facts-")}.yml`);
if (!fs.existsSync(factsFile)) { console.error(`${factsFile} doesn't exist.`); process.exit(1); }
const text = fs.readFileSync(factsFile, "utf8");
const doc = yaml.load(text);
const chosen = doc.facts.filter((f) => f.include === true || f.include === "yes");
if (!chosen.length) { console.log("Nothing is marked include: yes."); process.exit(0); }

if (flag === "--imported") {
	// Change only the include lines, so comments and layout stay as they are
	const ids = new Set(chosen.map((f) => f.id));
	let id = null;
	const out = text.split("\n").map((line) => {
		const m = line.match(/^\s*- id:\s*(\S+)/); if (m) id = m[1];
		return ids.has(id) && /^\s*include:\s*(yes|true)\s*$/.test(line) ? line.replace(/(yes|true)/, "imported") : line;
	});
	fs.writeFileSync(factsFile, out.join("\n"));
	console.log(`Marked imported: ${[...ids].join(", ")}`);
	process.exit(0);
}

const people = doc.people ?? {}, source = doc.source ?? {};

const TAGS = { birth: "BIRT", baptism: "BAPM", death: "DEAT", burial: "BURI", residence: "RESI", event: "EVEN" };
const lines = [];
const add = (level, tag, value) => {
	// GEDCOM lines are kept short; long values carry on in CONC lines
	const v = value == null ? "" : String(value).replace(/\s+/g, " ").trim();
	// and never break next to a space, which could be lost
	const parts = [];
	for (let i = 0; i < v.length || i === 0;) {
		let end = Math.min(i + 200, v.length);
		while (end < v.length && (v[end] === " " || v[end - 1] === " ")) end--;
		parts.push(v.slice(i, end)); i = end || 1;
	}
	lines.push(`${level} ${tag}${parts[0] ? " " + parts[0] : ""}`);
	for (const p of parts.slice(1)) lines.push(`${level + 1} CONC ${p}`);
};
const problems = ["title", "author", "url", "publisher"].filter((k) => !source[k]).map((k) => `source: needs a ${k}`);
for (const [ref, p] of Object.entries(people)) if (!p?.name) problems.push(`people: ${ref} needs a name`);

// People: everyone the chosen entries are about
const indi = new Map();
function person(ref, who) {
	if (indi.has(ref)) return indi.get(ref);
	const isNew = /^new:/.test(ref);
	const p = isNew ? { name: ref.replace(/^new:\s*/, ""), new: true } : people[ref];
	if (!p) { problems.push(`${who}: "${ref}" isn't listed under people`); return null; }
	const rec = { xref: `@I${indi.size + 1}@`, ref, data: p, events: [], names: [], famc: [], fams: [] };
	indi.set(ref, rec);
	return rec;
}
const cite = (f) => ({ page: f.page != null ? `${/\D/.test(f.page) ? "Pages" : "Page"} ${f.page}` : null, quote: f.quote });
const families = [];
// One family for each couple, however many entries mention them
const family = (h, w) => {
	let f = families.find((x) => x.h === h && x.w === w);
	if (!f) families.push(f = { h, w, children: [], marrs: [] });
	return f;
};
for (const f of chosen) {
	const who = f.id, refs = f.persons ?? [f.person];
	for (const ref of refs) {
		const p = person(ref, who); if (!p) continue;
		if (p.data.new && f.sex) p.data.sex ??= f.sex;
		if (TAGS[f.type]) {
			if (f.type === "event" && !f.title) problems.push(`${who}: an event needs a title`);
			p.events.push({ tag: TAGS[f.type], type: f.title, date: f.date, place: f.place, cite: cite(f), sort: f.sort, id: f.id });
		} else if (f.type === "name") p.names.push({ name: f.name, nameType: f.name_type ?? "birth", cite: cite(f) });
		else if (f.type === "marriage") {
			const s = person(f.spouse, who); if (!s) continue;
			const [h, w] = p.data.sex === "F" ? [s, p] : [p, s];
			family(h, w).marrs.push({ date: f.date, place: f.place, cite: cite(f) });
		} else if (f.type === "parents") {
			const h = f.father && person(f.father, who), w = f.mother && person(f.mother, who);
			const { children } = family(h, w); if (!children.includes(p)) children.push(p);
		} else problems.push(`${who}: unknown type "${f.type}"`);
	}
}
if (problems.length) { console.error(`Fix these in ${factsFile} first:\n  ` + problems.join("\n  ")); process.exit(1); }

// ---------- Write ----------
const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }).toUpperCase().replace(/ /g, " ");
add(0, "HEAD"); add(1, "SOUR", "wabbitinc-facts-to-gedcom"); add(2, "NAME", "wabbitinc facts-to-gedcom.mjs");
add(1, "DATE", today); add(1, "SUBM", "@U1@"); add(1, "FILE", `${scan}-import.ged`);
add(1, "GEDC"); add(2, "VERS", "5.5.1"); add(2, "FORM", "LINEAGE-LINKED"); add(1, "CHAR", "UTF-8");
add(0, "@U1@ SUBM"); add(1, "NAME", "wabbitinc genealogy");

families.forEach((f, i) => { f.xref = `@F${i + 1}@`; f.h?.fams.push(f.xref); f.w?.fams.push(f.xref); f.children.forEach((c) => c.famc.push(f.xref)); });
const citation = (level, c) => {
	add(level, "SOUR", "@S1@");
	if (c.page) {
		add(level + 1, "PAGE", c.page);
		add(level + 1, "_TMPLT"); add(level + 2, "FIELD"); add(level + 3, "NAME", "Page"); add(level + 3, "VALUE", c.page);
		add(level + 1, "NAME", c.page);
	}
	if (c.quote) { add(level + 1, "DATA"); add(level + 2, "TEXT", c.quote); }
};
for (const p of indi.values()) {
	add(0, `${p.xref} INDI`);
	add(1, "NAME", p.data.name);
	for (const n of p.names) { add(1, "NAME", n.name); add(2, "TYPE", n.nameType); citation(2, n.cite); }
	if (p.data.sex) add(1, "SEX", p.data.sex);
	if (p.data.rootsmagic_uid) add(1, "_UID", p.data.rootsmagic_uid);
	for (const e of p.events) {
		add(1, e.tag); if (e.type) add(2, "TYPE", e.type);
		if (e.date) add(2, "DATE", e.date); if (e.place) add(2, "PLAC", e.place);
		citation(2, e.cite);
	}
	for (const x of p.famc) add(1, "FAMC", x);
	for (const x of p.fams) add(1, "FAMS", x);
}
for (const f of families) {
	add(0, `${f.xref} FAM`);
	if (f.h) add(1, "HUSB", f.h.xref); if (f.w) add(1, "WIFE", f.w.xref);
	for (const c of f.children) add(1, "CHIL", c.xref);
	for (const m of f.marrs) { add(1, "MARR"); if (m.date) add(2, "DATE", m.date); if (m.place) add(2, "PLAC", m.place); citation(2, m.cite); }
}
// The source, with the footnote, short footnote and bibliography RootsMagic makes from the template
const { title, author, publisher, published } = source;
// Cloudflare doesn't find a scan's page without index.html
const url = String(source.url).replace(/^(https:\/\/scans\.wabbitinc\.com\/[^\/]+)\/?$/, "$1/index.html");
const names = author.trim().split(/\s+/), last = names.pop(), surname = last[0].toUpperCase() + last.slice(1);
const imprint = `${url}: ${publisher}, ${published ?? "n.d."}`;
add(0, "@S1@ SOUR");
add(1, "ABBR", `${surname}, "${title}"`);
add(1, "TITL", `${author}, <i>${title}</i> (${imprint}).`);
add(1, "_SUBQ", `${surname}, <i>${title}</i>.`);
add(1, "_BIBL", `${[surname, names.join(" ")].filter(Boolean).join(", ")}. <i>${title}</i>. ${imprint}${/\.$/.test(imprint) ? "" : "."}`);
if (source.note) add(1, "NOTE", source.note);
add(1, "_TMPLT"); add(2, "TID", "10000"); add(2, "TID2", "101");
for (const [name, value] of [["Author", author], ["Title", title], ["PubPlace", url], ["Publisher", publisher], ["PubDate", published]]) {
	add(2, "FIELD"); add(3, "NAME", name); if (value) add(3, "VALUE", value);
}

// The template itself, copied from a RootsMagic export
add(0, "_STMPLT"); add(1, "TID", "10000"); add(1, "TID2", "101");
add(1, "NAME", "Ancestry Record"); add(1, "DESC", "Ancestry.com record source transferred via TreeShare");
add(1, "FOOTNOTE", "[Author], <i>[Title]</i> (<[PubPlace]|N.p.>: <[Publisher]|n.p.>, <[PubDate]|n.d.>)<, [Page]>.");
add(1, "SHORT", "[Author:Surname], <i>[Title:Abbrev]</i><, [Page]>.");
add(1, "BIBLIO", "[Author:Reverse]. <i>[Title]</i>. <[PubPlace]|N.p.>: <[Publisher]|n.p.>, <[PubDate]|n.d.>.");
for (const [name, display, hint, longHint, type] of [
	["Author", "Author", "the author(s) of the record", "Separate multiple authors with a semicolon, like this: John Doe; Bill Smith; David Jones", "NAME"],
	["Title", "Title", "the title of the record", null, "TEXT"],
	["PubPlace", "Publish Place", "the place the record was published, if known", "N.p. [no place] automatically inserted if field is blank", "PLACE"],
	["Publisher", "Publisher", "the publisher of the record, if known", "n.p. [no publisher] automatically inserted if field is blank", "TEXT"],
	["PubDate", "Publish Date", "the date the record was published, if known", "n.d. [no date] automatically inserted if field is blank", "DATE"],
	["Page", "Detail", "specific detail for this citation", null, "TEXT"],
]) {
	add(1, "FIELD"); add(2, "NAME", name); add(2, "DISPLAY", display); add(2, "HINT", hint);
	if (longHint) add(2, "LONGHINT", longHint);
	add(2, "TYPE", type); add(2, "ISDETAIL", name === "Page" ? "Y" : "N");
}
add(0, "TRLR");

fs.mkdirSync("genealogy/staging/gedcoms", { recursive: true });
const out = path.join("genealogy/staging/gedcoms", `${scan}-import.ged`);
fs.writeFileSync(out, "\uFEFF" + lines.join("\r\n") + "\r\n");
console.log(`Wrote ${out}: ${indi.size} people, ${families.length} families, from ${chosen.map((f) => f.id).join(", ")}`);
