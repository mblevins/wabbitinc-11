// Brings an Ancestry GEDCOM export into the site. One way: nothing goes back to Ancestry.
//
//   npm run import-genealogy -- ~/ancestry-scratch/Blevins-Gamlin-4.ged
//
// It writes
//   _data/ancestry.json                     replaced every time; don't edit
//   content/genealogy/public-source/*.md    only for new records; never overwritten
// and, next to the export rather than in the site,
//   genealogy-output/combined.ged, markdown-only.ged and report.md
//
// If anything is wrong, it says so and writes nothing.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { load, buildModel, mergeFacts, normDate, validDate, yearOf, niceDate, plainName } from "../../_config/genealogy.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const gedPath = process.argv[2];
if (!gedPath || !fs.existsSync(gedPath)) { console.error("Usage: npm run import-genealogy -- <Ancestry export .ged>"); process.exit(1); }
const config = yaml.load(fs.readFileSync(path.join(root, "tools/genealogy/import.yml"), "utf8")) ?? {};
const duplicates = config.duplicates ?? {}, ignored = new Set(config.ignore_records ?? []);
const errors = [], report = [];
const stop = () => { if (errors.length) { console.error("Nothing was written. Please fix:\n- " + [...new Set(errors)].join("\n- ")); process.exit(1); } };

// ---------- Read the export, dropping Social Security numbers ----------
const SSN = /\b\d{3}-\d{2}-\d{4}\b/;
let scrubbed = 0;
const recs = new Map(), stack = [{ kids: [] }];
for (const line of fs.readFileSync(gedPath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
	const m = line.match(/^(\d+) (?:(@[^@]+@) )?(\S+) ?(.*)$/);
	if (!m) continue;
	let value = m[4];
	if (SSN.test(value)) { scrubbed++; value = value.replace(/Number:\s*\d{3}-\d{2}-\d{4};?\s*/g, "").replace(new RegExp(SSN, "g"), "[removed]"); }
	const level = Number(m[1]), node = { id: m[2], tag: m[3], value, kids: [] };
	stack.length = level + 1; stack[level].kids.push(node); stack[level + 1] = node;
	if (level === 0 && node.id) recs.set(node.id, node);
}
const all = (n, t) => n ? n.kids.filter((k) => k.tag === t) : [], one = (n, t) => all(n, t)[0];
const text = (n) => n ? n.value + n.kids.filter((k) => k.tag === "CONC" || k.tag === "CONT").map((k) => (k.tag === "CONT" ? "\n" : "") + k.value).join("") : "";
const cleanPlace = (p) => p?.replace(/(, )+/g, ", ").replace(/,\s*$/, "").trim() || null;
const real = (id) => duplicates[id] ?? id;
const birthYear = (r) => yearOf(one(one(r, "BIRT"), "DATE")?.value);
const living = (r) => !one(r, "DEAT") && (!birthYear(r) || new Date().getFullYear() - birthYear(r) < 110);
const livingNames = [...recs.values()].filter((r) => r.tag === "INDI" && living(r)).map((r) => plainName(one(r, "NAME")?.value)).filter((n) => /\s/.test(n));
const givenNames = [...new Set(livingNames.flatMap((n) => n.split(" ").slice(0, 1)))];

// ---------- Current site files ----------
const site = load({ root });
const anchors = new Map(site.persons.filter((p) => p.data.ancestry_id).map((p) => [p.data.ancestry_id, p]));
for (const [id, p] of anchors) if (!recs.has(id)) errors.push(`${p.slug}: ${id} isn't in this export. Was this person merged or deleted on Ancestry?`);
stop();

// ---------- Records (one census page, one register entry...) ----------
const collectionOf = (srcId) => one(recs.get(srcId), "_APID")?.value.match(/,(\d+)::/)?.[1];
const readCite = (s) => {
	const ap = (one(s, "_APID") ?? one(s, "_HPID"))?.value.match(/(\d+)::(\d+)/), collection = collectionOf(s.value);
	if (!collection || !ap) return { collection: collection ?? "1030" };
	return { collection, record: ap[2], spouseRecord: one(s, "_WPID")?.value.match(/::(\d+)/)?.[1], page: text(one(s, "PAGE")), data: text(one(one(s, "DATA"), "TEXT")), www: one(one(s, "DATA"), "WWW")?.value };
};
const citesIn = (n) => all(n, "SOUR").map(readCite);
const skip = (c) => !c.record || site.archives[c.collection]?.skip || ignored.has(`${c.collection}:${c.record}`);
const isCensusPage = (c) => /Census Place:/.test(c.page) && /Page: [^;]*\d/.test(c.page);
const pageKey = (c) => isCensusPage(c) ? `${c.collection}|${c.page.replace(/;? *Image:.*$/, "")}` : `${c.collection}:${c.record}`;

const FIELD = { "name": "name_in_record", "birth date": "born", "birth place": "birthplace", "residence date": null, "residence place": "residence", "arrival date": "arrived", "arrival place": "arrival_place", "death date": "died", "death place": "death_place", "marriage date": "married", "marriage place": "marriage_place" };
const readable = (v) => v.replace(/^abt /, "about ").trim();
function fields(data) {
	const out = {};
	for (const line of data.split("\n")) {
		const m = line.match(/^([A-Za-z ]+):\s*(.*)$/);
		if (!m || !m[2].trim()) continue;
		const k = m[1].toLowerCase(), v = readable(cleanPlace(m[2]) ?? "");
		if (k === "birth") { const b = v.match(/^(.*?) in (.*)$/); if (b) { out.born = b[1]; out.birthplace = b[2]; } else out.born = v; }
		else if (k in FIELD) { if (FIELD[k]) out[FIELD[k]] = v; }
	}
	return out;
}

// Everyone in the tree who appears on each record
const onPage = new Map();
for (const r of recs.values()) if (r.tag === "INDI" && !living(r)) {
	const id = real(r.id);
	for (const n of [r, ...r.kids]) for (const c of citesIn(n)) if (!skip(c)) {
		const k = pageKey(c); if (!onPage.has(k)) onPage.set(k, new Map());
		const page = onPage.get(k), old = page.get(id);
		if (!old || Object.keys(fields(c.data)).length > Object.keys(old.fields).length && r.id === id) page.set(id, { record: c.record, fields: fields(c.data) });
	}
}

// ---------- Which public-source file covers which record ----------
const fileFor = new Map();
for (const s of site.records) for (const p of s.data.people ?? []) if (p.ancestry_record) fileFor.set(`${s.data.collection}:${p.ancestry_record}`, s.id);
const existingIds = new Set([...site.records, ...site.scanned].map((s) => s.id));

const FAMS = [...recs.values()].filter((r) => r.tag === "FAM").filter((f) => {
	const used = ["HUSB", "WIFE"].map((t) => one(f, t)?.value).find((x) => duplicates[x]);
	if (used) report.push(`Skipped family ${f.id}, which uses the duplicate ${used}`);
	return !used;
}).map((f) => ({ node: f, husband: one(f, "HUSB")?.value, wife: one(f, "WIFE")?.value, children: [...new Set(all(f, "CHIL").map((c) => real(c.value)))] }))
	.filter((f) => [f.husband, f.wife, ...f.children].some((x) => anchors.has(x)));

const wanted = new Map(); // page key -> { cite, people }
const want = (c, id) => {
	if (skip(c) || !c.record) return;
	const k = pageKey(c);
	if (!wanted.has(k)) wanted.set(k, { cite: c, people: new Map() });
	const w = wanted.get(k);
	for (const [pid, e] of onPage.get(k) ?? []) if (!w.people.has(pid)) w.people.set(pid, e);
	if (id && !w.people.has(id)) w.people.set(id, { record: c.record, fields: fields(c.data) });
};
// A marriage record covers both people, under two record numbers
for (const f of FAMS) if (anchors.has(f.husband) || anchors.has(f.wife)) for (const m of all(f.node, "MARR")) for (const c of citesIn(m)) if (!skip(c)) {
	want(c, f.husband);
	const w = wanted.get(pageKey(c));
	if (c.spouseRecord) { w.people.set(f.wife, { record: c.spouseRecord, fields: {} }); w.alias = `${c.collection}:${c.spouseRecord}`; }
}
const aliases = new Set([...wanted.values()].map((w) => w.alias).filter(Boolean));
for (const id of anchors.keys()) {
	const r = recs.get(id);
	for (const n of [r, ...r.kids]) for (const c of citesIn(n)) if (!aliases.has(`${c.collection}:${c.record}`)) want(c, id);
}

// ---------- Draft files for new records ----------
const slugify = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const quote = (v) => /^[A-Za-z][\w .,()'’&\/-]*$/.test(String(v)) && !/^(yes|no|true|false|null|on|off|y|n)$/i.test(v) || /^\d{1,4}$/.test(String(v)) ? String(v) : JSON.stringify(String(v));
const nameOf = (id) => plainName(anchors.get(id)?.data.name ?? one(recs.get(id), "NAME")?.value);
const orderPeople = (w) => [...w.people.entries()].sort(([a], [b]) => (anchors.has(b) - anchors.has(a)) || birthYear(recs.get(a)) - birthYear(recs.get(b)));
const drafts = [];
for (const [k, w] of wanted) {
	const c = w.cite, archive = site.archives[c.collection];
	if (!archive) { errors.push(`Ancestry collection ${c.collection} ("${text(one([...recs.values()].find((r) => r.tag === "SOUR" && collectionOf(r.id) === c.collection), "TITL"))}") needs an entry in content/genealogy/archives.yml`); continue; }
	const ids = [...w.people.values()].map((p) => `${c.collection}:${p.record}`);
	const found = ids.map((i) => fileFor.get(i)).find(Boolean);
	if (found) {
		for (const [pid, p] of w.people) if (!fileFor.has(`${c.collection}:${p.record}`)) report.push(`${found}.md could also list ${nameOf(pid)} (ancestry_record: "${p.record}")`);
		ids.forEach((i) => { if (!fileFor.has(i)) fileFor.set(i, found); });
		continue;
	}
	const kv = {}; for (const part of c.page.split(";")) { const m = part.match(/^\s*([^:]+):\s*(.+?)\.?\s*$/); if (m) kv[m[1].trim()] = m[2].trim(); }
	const people = orderPeople(w), surname = slugify(nameOf(people[0][0]).split(" ").at(-1));
	const citation = {};
	if (kv["Roll"]) citation.roll = kv["Roll"].replace(/^[A-Z]+\d*_(?=\d)/, "");
	if (kv["Family History Film"]) citation.family_history_film = kv["Family History Film"];
	if (kv["Page"]) citation.page = kv["Page"].replace(/\.\d+$/, "");
	for (const x of ["Enumeration District", "Draft Board", "Film Number", "Film Description"]) if (kv[x]) citation[slugify(x).replace(/-/g, "_")] = kv[x];
	const census = kv["Census Place"], place = census ?? kv["Registration Location"] ?? null;
	const censusYear = archive.title.match(/^(\d{4}) .*Census|^(\d{4}) Census/)?.slice(1).find(Boolean);
	drafts.push({ k, c, archive, citation, people, place, date: censusYear ?? null,
		title: census ? `${censusYear} Census, ${census}` : `${archive.title}: ${people.slice(0, 2).map(([id]) => nameOf(id)).join(" and ")}`,
		slug: census ? `census-${censusYear}-${slugify(census.split(",")[0])}-${surname}` : `${slugify(archive.title.replace(/,? \d{4}s?-.*$/, "").replace(/^(\d{4}) Census of (.*)/, "census-$1-$2").replace(/ \(.*\)/, ""))}-${slugify(nameOf(people[0][0]))}`,
		longSlug: census ? `census-${censusYear}-${slugify(census.split(",")[0])}-${slugify(nameOf(people[0][0]))}` : null });
}
for (const d of drafts) { const same = drafts.filter((x) => x.slug === d.slug || x.was === d.slug); if (same.length > 1 || existingIds.has(d.slug)) { d.was = d.slug; d.slug = d.longSlug ?? `${d.slug}-${d.c.record}`; } }
for (const d of drafts) if (drafts.some((x) => x !== d && x.k !== d.k && (x.title === d.title || x.sameTitle === d.title))) { d.sameTitle = d.title; if (d.citation.page) d.title += `, page ${d.citation.page}`; }
for (const d of drafts) {
	if (existingIds.has(d.slug)) d.slug += `-${d.c.record}`;
	existingIds.add(d.slug);
	const url = d.c.www && !/ancestry\./.test(d.c.www) ? d.c.www : null;
	const lines = ["---", `title: ${quote(d.title)}`, `collection: "${d.c.collection}"   # ${d.archive.title}`];
	if (d.date) lines.push(`record_date: ${d.date}`);
	if (d.place) lines.push(`place: ${quote(d.place)}`);
	if (url) lines.push(`url: ${url}`);
	if (Object.keys(d.citation).length) lines.push("citation:", ...Object.entries(d.citation).map(([k, v]) => `  ${k}: ${quote(v)}`));
	lines.push("people:");
	for (const [id, p] of d.people) {
		if (anchors.has(id)) lines.push(`  - person: ${anchors.get(id).slug}`);
		else lines.push(`  - name: ${quote(nameOf(id))}`, `    ancestry_id: "${id}"`);
		for (const [k, v] of Object.entries(p.fields)) if (v) lines.push(`    ${k}: ${quote(v)}`);
		lines.push(`    ancestry_record: "${p.record}"`);
		fileFor.set(`${d.c.collection}:${p.record}`, d.slug);
	}
	lines.push("---", "");
	d.file = `content/genealogy/public-source/${d.slug}.md`; d.text = lines.join("\n");
}
stop();

// ---------- _data/ancestry.json ----------
const sourceIds = (n) => [...new Set(citesIn(n).filter((c) => !skip(c)).map((c) => fileFor.get(`${c.collection}:${c.record}`)).filter(Boolean))];
const mentionsLiving = (t) => givenNames.some((g) => new RegExp(`\\b${g}\\b`, "i").test(t)) || /\bMike\b/.test(t);
const fact = (n, notes) => {
	const date = normDate(one(n, "DATE")?.value);
	if (date && !validDate(date)) report.push(`Unusual date on Ancestry: "${one(n, "DATE").value}"`);
	return { tag: n.tag, title: one(n, "TYPE")?.value, date, place: cleanPlace(one(n, "PLAC")?.value), notes: notes ? all(n, "NOTE").map(text).filter((t) => !mentionsLiving(t)) : [], cites: sourceIds(n).map((id) => ({ id, page: "" })) };
};
const people = {}, families = [];
const addPerson = (id) => {
	if (!id || people[id]) return;
	const r = recs.get(id), page = anchors.get(id), notes = page && page.data.ancestry_notes !== false;
	const tags = page ? ["BIRT", "BAPM", "DEAT", "BURI", "RESI", "EVEN"] : ["BIRT", "DEAT"];
	people[id] = { name: one(r, "NAME")?.value, sex: one(r, "SEX")?.value, facts: r.kids.filter((k) => tags.includes(k.tag)).map((k) => fact(k, notes)) };
	if (!page) { people[id].facts = tags.map((t) => people[id].facts.find((f) => f.tag === t)).filter(Boolean).map((f) => ({ ...f, cites: [], notes: [] })); return; }
	people[id].notes = notes ? all(r, "NOTE").map(text).filter((t) => !mentionsLiving(t)) : [];
	people[id].sources = sourceIds(r);
	people[id].otherTrees = citesIn(r).some((c) => c.collection === "1030");
};
for (const id of anchors.keys()) if (living(recs.get(id))) errors.push(`${anchors.get(id).slug}: no death is recorded, so this person may be living`); else addPerson(id);
for (const f of FAMS) {
	const safe = (x) => x && !living(recs.get(x)) ? x : null;
	const hidden = [f.husband, f.wife, ...f.children].filter((x) => x && living(recs.get(x))).length;
	if (hidden) report.push(`Left out ${hidden} possibly living ${hidden > 1 ? "people" : "person"} from a family`);
	const husband = safe(f.husband), wife = safe(f.wife), parentsOnly = !anchors.has(f.husband) && !anchors.has(f.wife);
	const children = f.children.filter(safe).filter((c) => !parentsOnly || anchors.has(c));
	[husband, wife, ...children].forEach(addPerson);
	families.push({ husband, wife, children, facts: parentsOnly ? [] : all(f.node, "MARR").map((m) => fact(m, true)) });
}
// What Ancestry says about each record now, to spot later changes
const records = {};
for (const w of wanted.values()) for (const p of w.people.values()) records[`${w.cite.collection}:${p.record}`] = p.fields;
for (const [k, now] of Object.entries(records)) {
	const before = site.ancestry.records?.[k];
	if (before && JSON.stringify(before) !== JSON.stringify(now)) report.push(`Ancestry's details changed for ${fileFor.get(k)}.md: was ${JSON.stringify(before)}, now ${JSON.stringify(now)}`);
}
const ancestry = { about: "Generated by tools/genealogy/import.mjs. Don't edit: the next import replaces it.", people, families, records };
stop();

// ---------- Check it all fits, before writing anything ----------
const matter = (await import("gray-matter")).default;
const newRecords = drafts.map((d) => { const g = matter(d.text); return { slug: d.slug, id: d.slug, data: g.data, body: g.content.trim(), input: "./" + d.file }; });
const model = buildModel({ ...site, records: [...site.records, ...newRecords], ancestry });
errors.push(...model.errors);

// ---------- GEDCOM 5.5.1 ----------
const SITE = "https://wabbitinc.com";
const peopleWithPages = Object.values(model.people);
function gedcom(combined) {
	const out = [];
	const put = (level, tag, value = "") => String(value).split("\n").forEach((line, i) => {
		let t = i ? "CONT" : tag, l = i ? level + 1 : level, chars = [...line], first = true;
		do {
			let n = Math.min(200, chars.length);
			while (n < chars.length && n > 1 && (chars[n - 1] === " " || chars[n] === " ")) n--;
			out.push(`${l} ${first ? t : "CONC"}${n ? " " + chars.slice(0, n).join("") : ""}`);
			if (first) { l = level + 1; first = false; }
			chars = chars.slice(n);
		} while (chars.length);
	});
	const ids = new Map(), pid = (k) => { if (!ids.has(k)) ids.set(k, `@I${ids.size + 1}@`); return ids.get(k); };
	const srcs = new Map(), sid = (k) => { if (!srcs.has(k)) srcs.set(k, `@S${srcs.size + 1}@`); return srcs.get(k); };
	const cite = (l, c, questioned = {}) => { put(l, "SOUR", sid(c.id)); if (c.page) put(l + 1, "PAGE", c.page); if (questioned[c.id]) { put(l + 1, "NOTE", `Questioned: ${questioned[c.id]}`); put(l + 1, "QUAY", "0"); } };
	const writeFact = (f, q) => {
		if (f.date || f.place || f.tag === "EVEN" || f.tag === "RESI") put(1, f.tag); else put(1, f.tag, "Y");
		if (f.title) put(2, "TYPE", f.title); if (f.date) put(2, "DATE", validDate(f.date) ? f.date : `(${f.date})`); if (f.place) put(2, "PLAC", f.place);
		for (const o of f.otherPlaces ?? []) put(2, "NOTE", `Place also given as ${o.place} (${o.cites.map((c) => model.sources[c.id].title + (c.page ? `, ${c.page}` : "")).join("; ")})`);
		for (const n of f.notes ?? []) put(2, "NOTE", n);
		f.cites.forEach((c) => cite(2, c, q));
	};
	const fams = model.families.filter((f) => combined || f.localFacts.length || f.children.some((c) => model.people[c]?.data.parents))
		.map((f, i) => ({ ...f, id: `@F${i + 1}@`, children: combined ? f.children : f.children.filter((c) => model.people[c]?.data.parents), facts: combined ? f.facts : mergeFacts(f.localFacts) }));
	const everyone = new Set([...Object.keys(model.people), ...fams.flatMap((f) => [f.husband, f.wife, ...f.children]).filter(Boolean)]);
	put(0, "HEAD"); put(1, "SOUR", "WABBITINC"); put(2, "NAME", "Wabbitinc genealogy import"); put(1, "SUBM", "@U1@"); put(1, "GEDC"); put(2, "VERS", "5.5.1"); put(2, "FORM", "LINEAGE-LINKED"); put(1, "CHAR", "UTF-8");
	out.push("0 @U1@ SUBM"); put(1, "NAME", "Wabbitinc");
	const order = ["BIRT", "BAPM", "EVEN", "RESI", "DEAT", "BURI"];
	for (const k of everyone) {
		const p = model.people[k], r = model.ref(k);
		out.push(`0 ${pid(k)} INDI`); put(1, "NAME", r.name); if (p?.nickname) put(2, "NICK", p.nickname);
		for (const a of p?.aka ?? []) { put(1, "NAME", a.name); put(2, "TYPE", a.type ?? "aka"); a.cites.forEach((c) => cite(2, c)); }
		if (r.sex) put(1, "SEX", r.sex);
		const facts = p ? (combined ? p.facts : mergeFacts(p.localFacts)) : combined ? ancestry.people[k]?.facts ?? [] : [];
		[...facts].sort((a, b) => order.indexOf(a.tag) - order.indexOf(b.tag)).forEach((f) => writeFact(f, p?.questioned));
		if (p) {
			if (p.body) put(1, "NOTE", p.body.replace(/\[@(\S+?)(?:\s+([^\]]*))?\]/g, (_, s, g) => `(${model.sources[s].title}${g ? `, ${g}` : ""})`));
			if (combined) { p.notes.forEach((n) => put(1, "NOTE", n)); p.extraCites.forEach((c) => cite(1, c, p.questioned)); }
			if (p.ancestryId) { put(1, "REFN", p.ancestryId.replace(/@/g, "")); put(2, "TYPE", "Ancestry person ID"); }
		}
		for (const f of fams) { if (f.husband === k || f.wife === k) put(1, "FAMS", f.id); if (f.children.includes(k)) put(1, "FAMC", f.id); }
	}
	for (const f of fams) { out.push(`0 ${f.id} FAM`); if (f.husband) put(1, "HUSB", pid(f.husband)); if (f.wife) put(1, "WIFE", pid(f.wife)); f.children.forEach((c) => put(1, "CHIL", pid(c))); f.facts.forEach((x) => writeFact(x)); }
	for (const [k, id] of srcs) {
		const s = model.sources[k]; out.push(`0 ${id} SOUR`); put(1, "TITL", s.title); if (s.author) put(1, "AUTH", s.author);
		const pub = [s.citation, s.url ? SITE + s.url : null].filter(Boolean).join(". "); if (pub) put(1, "PUBL", pub);
		if (s.note) put(1, "NOTE", s.note);
	}
	out.push("0 TRLR");
	return out.join("\r\n") + "\r\n";
}

// ---------- Report ----------
for (const d of drafts) if (d.people.every(([, p]) => !Object.keys(p.fields).length)) report.push(`${d.slug}.md: the export has no details for this record, so add them from Ancestry if you like`);
for (const p of peopleWithPages) {
	for (const [t, word] of [["BIRT", "birth"], ["DEAT", "death"], ["BURI", "burial"]]) { const f = p.facts.filter((x) => x.tag === t); if (f.length > 1) report.push(`${p.plain}: sources disagree on the ${word} (${f.map((x) => niceDate(x.date) || x.place).join(" / ")}). The first is shown as the main one.`); }
	for (const [s, why] of Object.entries(p.questioned)) report.push(`${p.plain}: questioned source ${s}. ${why}`);
}
for (const f of model.families) if (f.facts.length > 1) report.push(`${[f.husband, f.wife].map((x) => model.ref(x).plain).join(" and ")}: sources disagree on the marriage (${f.facts.map((x) => niceDate(x.date)).join(" / ")}). The first is shown as the main one.`);
if (scrubbed) report.push(`Removed Social Security numbers from ${scrubbed} lines of the export`);
const summary = [...new Set(report)];

if (!errors.length) {
	const outDir = path.join(path.dirname(path.resolve(gedPath)), "genealogy-output");
	const files = [[path.join(root, "_data/ancestry.json"), JSON.stringify(ancestry, null, "\t") + "\n"], ...drafts.map((d) => [path.join(root, d.file), d.text]),
		[path.join(outDir, "combined.ged"), gedcom(true)], [path.join(outDir, "markdown-only.ged"), gedcom(false)]];
	for (const [f, t] of files) {
		if (SSN.test(t)) errors.push(`${path.basename(f)} would contain something like a Social Security number`);
		for (const n of livingNames) if (t.includes(n)) errors.push(`${path.basename(f)} would name someone who may be living`);
	}
	stop();
	files.push([path.join(outDir, "report.md"), `# Import report\n\nFrom ${path.basename(gedPath)}\n\n## New public-source files\n\n${drafts.map((d) => `- ${d.slug}.md`).join("\n") || "None"}\n\n## Worth a look\n\n${summary.map((s) => `- ${s}`).join("\n") || "Nothing"}\n`]);
	for (const [f, t] of files) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
	console.log(`${drafts.length} new public-source file${drafts.length === 1 ? "" : "s"}\n${drafts.map((d) => `  ${d.slug}.md`).join("\n")}\n\nWorth a look:\n- ${summary.join("\n- ")}\n\nGEDCOM files and this report are in ${outDir}`);
}
stop();
