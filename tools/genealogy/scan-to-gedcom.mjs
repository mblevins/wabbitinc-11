// Phase 2 for a scan: turns the entries marked `include: yes` in a scan's facts.yml into a small
// GEDCOM to import into RootsMagic. People who are already in RootsMagic are written with their
// name, sex and RootsMagic ID, to be merged with the existing person after importing.
//
//   node tools/genealogy/scan-to-gedcom.mjs scan26082601            writes gedcoms/scan26082601-import.ged
//   node tools/genealogy/scan-to-gedcom.mjs scan26082601 --imported  once it's in RootsMagic: marks those entries imported
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import yaml from "js-yaml";

const [scan, flag] = process.argv.slice(2);
if (!/^scan\d{8}$/.test(scan ?? "")) { console.error("Usage: node tools/genealogy/scan-to-gedcom.mjs scan{date}{number} [--imported]"); process.exit(1); }
const dir = path.join("content/genealogy/scanned", scan), factsFile = path.join(dir, "facts.yml");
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

const people = Object.fromEntries(fs.readdirSync("content/genealogy/persons").filter((f) => f.endsWith(".md"))
	.map((f) => [f.slice(0, -3), matter(fs.readFileSync(path.join("content/genealogy/persons", f), "utf8")).data]));
const index = matter(fs.readFileSync(path.join(dir, "index.md"), "utf8")).data;

const TAGS = { birth: "BIRT", baptism: "BAPM", death: "DEAT", burial: "BURI", residence: "RESI", event: "EVEN" };
const lines = [];
const add = (level, tag, value) => {
	// GEDCOM lines are kept short; long values carry on in CONC lines
	const v = value == null ? "" : String(value).replace(/\s+/g, " ").trim();
	const parts = []; for (let i = 0; i < v.length || i === 0; i += 200) parts.push(v.slice(i, i + 200));
	lines.push(`${level} ${tag}${parts[0] ? " " + parts[0] : ""}`);
	for (const p of parts.slice(1)) lines.push(`${level + 1} CONC ${p}`);
};
const problems = [];

// People: everyone the chosen entries are about
const indi = new Map();
function person(ref, who) {
	if (indi.has(ref)) return indi.get(ref);
	const isNew = /^new:/.test(ref);
	const p = isNew ? { name: ref.replace(/^new:\s*/, ""), new: true } : people[ref];
	if (!p) { problems.push(`${who}: no person file "${ref}"`); return null; }
	const rec = { xref: `@I${indi.size + 1}@`, ref, data: p, events: [], names: [], famc: [], fams: [] };
	indi.set(ref, rec);
	return rec;
}
const cite = (f) => ({ page: f.page != null ? `p. ${f.page}` : null, quote: f.quote });
const families = [];
for (const f of chosen) {
	const who = f.id, refs = f.persons ?? [f.person];
	for (const ref of refs) {
		const p = person(ref, who); if (!p) continue;
		if (TAGS[f.type]) {
			if (f.type === "event" && !f.title) problems.push(`${who}: an event needs a title`);
			p.events.push({ tag: TAGS[f.type], type: f.title, date: f.date, place: f.place, cite: cite(f), sort: f.sort, id: f.id });
		} else if (f.type === "name") p.names.push({ name: f.name, nameType: f.name_type ?? "birth", cite: cite(f) });
		else if (f.type === "marriage") {
			const s = person(f.spouse, who); if (!s) continue;
			const [h, w] = p.data.sex === "F" ? [s, p] : [p, s];
			families.push({ h, w, children: [], marr: { date: f.date, place: f.place, cite: cite(f) } });
		} else if (f.type === "parents") {
			const h = f.father && person(f.father, who), w = f.mother && person(f.mother, who);
			families.push({ h, w, children: [p] });
		} else problems.push(`${who}: unknown type "${f.type}"`);
	}
}
if (problems.length) { console.error("Fix these in facts.yml first:\n  " + problems.join("\n  ")); process.exit(1); }

// ---------- Write ----------
const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }).toUpperCase().replace(/ /g, " ");
add(0, "HEAD"); add(1, "SOUR", "wabbitinc-scan-to-gedcom"); add(2, "NAME", "wabbitinc scan-to-gedcom.mjs");
add(1, "DATE", today); add(1, "SUBM", "@U1@"); add(1, "FILE", `${scan}-import.ged`);
add(1, "GEDC"); add(2, "VERS", "5.5.1"); add(2, "FORM", "LINEAGE-LINKED"); add(1, "CHAR", "UTF-8");
add(0, "@U1@ SUBM"); add(1, "NAME", "wabbitinc genealogy");

families.forEach((f, i) => { f.xref = `@F${i + 1}@`; f.h?.fams.push(f.xref); f.w?.fams.push(f.xref); f.children.forEach((c) => c.famc.push(f.xref)); });
const citation = (level, c) => {
	add(level, "SOUR", "@S1@");
	if (c.page) add(level + 1, "PAGE", c.page);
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
	if (f.marr) { add(1, "MARR"); if (f.marr.date) add(2, "DATE", f.marr.date); if (f.marr.place) add(2, "PLAC", f.marr.place); citation(2, f.marr.cite); }
}
add(0, "@S1@ SOUR");
add(1, "ABBR", scan);
add(1, "TITL", doc.source?.title ?? index.title);
if (doc.source?.author ?? index.author) add(1, "AUTH", doc.source?.author ?? index.author);
add(1, "REFN", scan);
add(1, "NOTE", [doc.source?.note, `Scanned ${index.date instanceof Date ? index.date.toISOString().slice(0, 10) : index.date ?? ""}. Pictures and transcription: https://wabbitinc.com/scans/${scan}/`].filter(Boolean).join(" "));
add(0, "TRLR");

fs.mkdirSync("gedcoms", { recursive: true });
const out = path.join("gedcoms", `${scan}-import.ged`);
fs.writeFileSync(out, "\uFEFF" + lines.join("\r\n") + "\r\n");
console.log(`Wrote ${out}: ${indi.size} people, ${families.length} families, from ${chosen.map((f) => f.id).join(", ")}`);
