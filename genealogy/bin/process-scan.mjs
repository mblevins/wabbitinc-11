// The mechanical steps for scans of family papers. Claude does the reading: it writes the
// transcription and the facts (see .claude/skills/genealogy-process-scan).
//
//   node genealogy/bin/process-scan.mjs status  [scan26082601]   says what needs doing
//   node genealogy/bin/process-scan.mjs thumbs  [scan26082601]   makes the thumbnails
//   node genealogy/bin/process-scan.mjs build   [scan26082601]   makes index.html in the scan folder
//   node genealogy/bin/process-scan.mjs publish [scan26082601]   builds, uploads the scan folder to Cloudflare,
//                                                                and puts the page on the site
//
// With no scan named, it goes through every folder in genealogy/staging/scans and skips the ones with nothing
// to do: index.html is newer than the pictures and control.yml. A scan that's named is always done.
//
// publish also takes --dry-run (says what it would do) and, for one scan, --force (replaces a site page edited by hand).
//
// Reads:   genealogy/staging/scans/{scan}/*.jpeg             the pictures
//          genealogy/staging/scans/{scan}/control.yml        how to process it. It can be left out, and so can anything in it:
//                                                              title:       the page's title (default: the transcription's, or the scan's name)
//                                                              notes:       Markdown to add to the page (default: none)
//                                                              transcribe:  yes, no or excerpts (default: no). With excerpts, the page has
//                                                                           the excerpts Claude put in index.html, between
//                                                                           <!-- excerpts --> and <!-- /excerpts -->. They're kept
//                                                                           there, and every build carries them over
//                                                              copyrighted: yes or no (default: no). If yes, only index.html is
//                                                                           uploaded, and it has a summary or excerpts instead of the pictures,
//                                                                           the transcription and the facts' quotes
//          genealogy/staging/scans/{scan}/summary.md         the summary, if copyrighted is yes and transcribe isn't excerpts
//          genealogy/staging/scans/{scan}/transcription.md   if transcribe is yes: front matter, introduction,
//                                                            "## Page N (IMG_1234)" sections
//          genealogy/facts/facts-26082601.yml                the facts; every one is listed, whatever its `include`.
//                                                            Needed if transcribe is yes
//
// Everything it makes goes in the scan folder, which is what's uploaded, less any .md and .yml files.
// The site gets one file, content/genealogy/scanned/{scan}/index.html: the same page, with front matter
// in place of the header and styles, which the site's own layout adds.
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { execFileSync } from "node:child_process";
import matter from "gray-matter";
import yaml from "js-yaml";
import markdownIt from "markdown-it";
import { niceDate, normDate, plainName, validDate } from "../../_config/genealogy.js";

const SITE = "https://wabbitinc.com", PICTURES = "https://scans.wabbitinc.com", BUCKET = "cloudflare:/scans";
const stop = (message) => { console.error(message); process.exit(1); };

const args = process.argv.slice(2);
const [command, scan, ...extra] = args.filter((a) => !a.startsWith("--")), flags = args.filter((a) => a.startsWith("--"));
const badFlag = flags.find((f) => command !== "publish" || !["--dry-run", "--force"].includes(f) || (f === "--force" && !scan));
if (!["status", "thumbs", "build", "publish"].includes(command) || (scan && !/^scan\d{8}$/.test(scan)) || extra.length || badFlag)
	stop("Usage: node genealogy/bin/process-scan.mjs status|thumbs|build|publish [scan{date}{number}]\n       With no scan, it does every folder that needs it.\n       publish also takes --dry-run and, for one scan, --force");

const SCANS = "genealogy/staging/scans", dryRun = flags.includes("--dry-run");
const picturesIn = (folder) => fs.readdirSync(folder).filter((f) => /^[\w-]+\.jpeg$/.test(f) && !f.endsWith("-thumb.jpeg")).sort().map((f) => f.slice(0, -5));
const pictureList = (list) => `<!-- pictures: ${list.join(" ")} -->`;

// ---------- Which scans need doing ----------
// Why a scan needs doing, or null if it doesn't
function reason(name) {
	const folder = path.join(SCANS, name), html = path.join(folder, "index.html"), control = path.join(folder, "control.yml");
	const onSite = path.join("content/genealogy/scanned", name, "index.html"), time = (f) => fs.statSync(f).mtimeMs;
	if (!fs.existsSync(html)) return "not built yet";
	if (fs.existsSync(control) && time(control) >= time(html)) return "control.yml has changed";
	const list = picturesIn(folder), changed = list.filter((p) => time(path.join(folder, `${p}.jpeg`)) >= time(html));
	if (changed.length) return `${changed.join(", ")} changed`;
	// A picture copied in keeps its old date, so the names are compared too
	if (!fs.readFileSync(html, "utf8").includes(pictureList(list))) return "pictures added or removed";
	// The site's page is written last, after the upload
	if (command !== "build" && (!fs.existsSync(onSite) || time(onSite) < time(html))) return "built but not published";
	return null;
}

if (!scan || command === "status") {
	const all = scan ? [scan] : fs.existsSync(SCANS) ? fs.readdirSync(SCANS).filter((f) => /^scan\d{8}$/.test(f)).sort() : [];
	if (!all.length) stop(`No scans in ${SCANS}.`);
	if (scan && !fs.existsSync(path.join(SCANS, scan))) stop(`${path.join(SCANS, scan)} doesn't exist.`);
	const failed = [];
	for (const name of all) {
		const why = reason(name);
		if (!why && command !== "thumbs") { console.log(`${name}: nothing to do`); continue; }
		console.log(`${name}: ${why ?? "thumbnails"}`);
		if (command === "status") continue;
		try { execFileSync(process.execPath, [process.argv[1], command, name, ...flags], { stdio: "inherit" }); }
		catch { failed.push(name); }
	}
	if (failed.length) stop(`\nNot done: ${failed.join(", ")}. The reasons are above.`);
	process.exit(0);
}

const dir = path.join(SCANS, scan), siteDir = path.join("content/genealogy/scanned", scan);
const factsFile = path.join("genealogy/facts", `${scan.replace("scan", "facts-")}.yml`);
if (!fs.existsSync(dir)) stop(`${dir} doesn't exist.`);
const pictures = picturesIn(dir);
if (!pictures.length) stop(`No .jpeg pictures in ${dir}. Names can have letters, numbers, - and _.`);

function readControl() {
	const file = path.join(dir, "control.yml");
	let c;
	try { c = (fs.existsSync(file) && yaml.load(fs.readFileSync(file, "utf8"))) || {}; } catch (e) { stop(`Can't read ${file}: ${e.message}`); }
	const settings = ["title", "notes", "transcribe", "copyrighted"];
	const unknown = typeof c === "object" && !Array.isArray(c) ? Object.keys(c).filter((k) => !settings.includes(k)) : ["text that isn't a setting"];
	if (unknown.length) stop(`${file}: doesn't take ${unknown.join(", ")}. It can have ${settings.join(", ")}.`);
	const yes = (key) => {
		const value = String(c[key] ?? "no").toLowerCase();
		if (!["yes", "no", "true", "false"].includes(value)) stop(`${file}: ${key} should be yes or no.`);
		return ["yes", "true"].includes(value);
	};
	const excerpts = String(c.transcribe).toLowerCase() === "excerpts";
	if (excerpts) c.transcribe = "no";
	else if (!["yes", "no", "true", "false"].includes(String(c.transcribe ?? "no").toLowerCase())) stop(`${file}: transcribe should be yes, no or excerpts.`);
	return { title: c.title, excerpts, notes: String(c.notes ?? "").trim(), transcribe: yes("transcribe"), copyrighted: yes("copyrighted") };
}

// ---------- Thumbnails ----------
function thumbs() {
	let made = 0;
	for (const p of pictures) {
		const from = path.join(dir, `${p}.jpeg`), to = path.join(dir, `${p}-thumb.jpeg`);
		if (fs.existsSync(to) && fs.statSync(to).mtimeMs >= fs.statSync(from).mtimeMs) continue;
		execFileSync("sips", ["-Z", "200", from, "--out", to], { stdio: ["ignore", "ignore", "inherit"] });
		made++;
	}
	console.log(`${pictures.length} pictures, ${made} new thumbnails`);
}

// ---------- The facts, laid out like the ones on a person's page ----------
const esc = (s) => String(s).replace(/\s+/g, " ").trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LABELS = { birth: "Born", baptism: "Baptized", death: "Died", burial: "Buried", residence: "Lived in", marriage: "Married", name: "Name", parents: "Parents" };

// `people` is the list in the facts file. Anyone with a page on the site is linked to it, matched by RootsMagic ID.
const personPages = Object.fromEntries(fs.readdirSync("content/genealogy/persons").filter((f) => f.endsWith(".md"))
	.map((f) => [matter(fs.readFileSync(path.join("content/genealogy/persons", f), "utf8")).data.rootsmagic_uid, f.slice(0, -3)]));
function personLink(ref, people) {
	if (/^new:/.test(ref)) return esc(plainName(ref.replace(/^new:\s*/, "")));
	if (!people[ref]?.name) stop(`${factsFile}: "${ref}" isn't listed under people`);
	const name = esc(plainName(people[ref].name)), page = personPages[people[ref].rootsmagic_uid];
	return page ? `<a href="/Genealogy/persons/${page}/">${name}</a>` : name;
}

function factsSection(facts, people) {
	const byPerson = new Map(), problems = [], ids = new Set();
	for (const f of facts) {
		if (!f.id || ids.has(f.id)) problems.push(`${f.id ?? "an entry"}: every entry needs an id of its own`);
		ids.add(f.id);
		if (f.type !== "event" && !LABELS[f.type]) problems.push(`${f.id}: unknown type "${f.type}"`);
		if (f.type === "event" && !f.title) problems.push(`${f.id}: an event needs a title`);
		if (f.type === "marriage" && !f.spouse) problems.push(`${f.id}: a marriage needs a spouse`);
		if (f.type === "name" && !f.name) problems.push(`${f.id}: a name entry needs a name`);
		if (f.type === "parents" && !f.father && !f.mother) problems.push(`${f.id}: parents needs a father or mother`);
		if (f.date != null && !validDate(normDate(f.date))) problems.push(`${f.id}: can't read the date "${f.date}"`);
		const refs = f.persons ?? [f.person];
		if (refs.some((r) => !r)) { problems.push(`${f.id}: needs a person`); continue; }
		for (const r of refs) byPerson.set(r, [...(byPerson.get(r) ?? []), f]);
	}
	if (problems.length) stop(`Fix these in ${factsFile} first:\n  ` + problems.join("\n  "));

	const row = (f) => {
		const label = f.type === "event" ? esc(f.title) : LABELS[f.type] + (f.type === "marriage" ? ` ${personLink(f.spouse, people)}` : "");
		const what = f.type === "name" ? esc(plainName(f.name))
			: f.type === "parents" ? [f.father, f.mother].filter(Boolean).map((r) => personLink(r, people)).join(" and ")
			: [f.date != null && niceDate(normDate(f.date)), f.place].filter(Boolean).map(esc).join(", ");
		const from = [f.page != null && `Page ${esc(f.page)}`, f.quote && `“${esc(f.quote)}”`].filter(Boolean).join(": ");
		return `<tr><th scope="row">${label}</th><td>${[what, from && `<span class="quiet">${from}</span>`, f.note && `<span class="quiet">Note: ${esc(f.note)}</span>`].filter(Boolean).join("<br>")}</td></tr>`;
	};
	// No blank lines inside a table: they'd end the HTML block in Markdown
	return ["## Facts", ...[...byPerson].map(([ref, list]) => `### ${personLink(ref, people)}\n\n<table class="facts">\n<tbody>\n${list.map(row).join("\n")}\n</tbody>\n</table>`)].join("\n\n");
}

// ---------- Putting the page together ----------
const read = (file) => fs.existsSync(file) ? fs.readFileSync(file, "utf8") : stop(`${file} doesn't exist yet.`);
const picture = (p, alt) => `<a href="${PICTURES}/${scan}/${p}.jpeg" target="_blank"><img src="${PICTURES}/${scan}/${p}-thumb.jpeg" alt="${esc(alt)}" loading="lazy"></a>`;

// Excerpts live only in index.html. The site's copy, which is in git, is the fallback if the scan folder's is lost
const EXCERPTS = "<!-- excerpts go here -->";
function readExcerpts() {
	for (const file of [path.join(dir, "index.html"), path.join("content/genealogy/scanned", scan, "index.html")]) {
		const found = fs.existsSync(file) && fs.readFileSync(file, "utf8").match(/<!-- excerpts -->([\s\S]*?)<!-- \/excerpts -->/)?.[1].trim();
		if (found) return found;
	}
	stop(`${scan} has no excerpts yet. Ask Claude to process it.`);
}
function build() {
	const control = readControl(), file = path.join(dir, "transcription.md");
	if (control.transcribe && !fs.existsSync(file)) stop(`${scan} hasn't been transcribed yet. Ask Claude to process it.`);
	if (!control.transcribe && fs.existsSync(file)) console.log(`Leaving out transcription.md, because control.yml doesn't have transcribe: yes`);
	const excerpts = control.excerpts ? readExcerpts() : null;
	const { data, content } = control.transcribe ? matter(fs.readFileSync(file, "utf8")) : { data: {}, content: "" };
	if (control.transcribe) {
		if (!data.title || !(data.date instanceof Date)) stop("transcription.md: the front matter needs a title and a date like 2026-08-26.");
		const newer = pictures.filter((p) => fs.statSync(path.join(dir, `${p}.jpeg`)).mtimeMs > fs.statSync(file).mtimeMs);
		if (newer.length) console.warn(`Check ${newer.join(", ")}: changed since the transcription was written`);
	}
	data.title = control.title ?? data.title ?? scan;
	data.date ??= new Date(scan.replace(/^scan(\d\d)(\d\d)(\d\d).*/, "20$1-$2-$3"));
	if (isNaN(data.date)) stop(`${scan} doesn't start with a date like 260826.`);
	const { facts = [], people = {} } = (control.transcribe || fs.existsSync(factsFile) ? yaml.load(read(factsFile)) : null) ?? {};

	const summaryFile = path.join(dir, "summary.md");
	const summary = !control.copyrighted || excerpts ? null : fs.existsSync(summaryFile) ? fs.readFileSync(summaryFile, "utf8").trim() : "";
	if (summary === "") stop(`${scan} is copyrighted, so it needs a summary in ${summaryFile}. Ask Claude to process it.`);

	// Pages: every picture is either a page or named in `other_pictures`, so none is skipped by mistake
	const [intro, ...rest] = content.split(/^(?=## Page )/m);
	const pages = rest.map((text) => {
		const m = text.match(/^## Page (\d+) \(([\w-]+)\)[ \t]*\n([\s\S]*)$/);
		if (!m) stop(`transcription.md: can't read the heading "${text.split("\n")[0]}". It should be like "## Page 3 (IMG_4017)".`);
		return { number: Number(m[1]), picture: m[2], text: m[3].trim() };
	});
	const others = data.other_pictures ?? [], used = [...pages.map((p) => p.picture), ...others], problems = [];
	pages.forEach((p, i) => { if (p.number !== i + 1) problems.push(`page ${p.number} is out of order`); });
	if (control.transcribe) for (const p of pictures) if (!used.includes(p)) problems.push(`${p} isn't transcribed or listed in other_pictures`);
	for (const p of new Set(used)) {
		if (!pictures.includes(p)) problems.push(`${p}.jpeg isn't in ${dir}`);
		if (used.filter((x) => x === p).length > 1) problems.push(`${p} is used more than once`);
	}
	if (problems.length) stop("Fix these in transcription.md first:\n  " + problems.join("\n  "));

	// A quote that isn't in the transcription may be a slip, or may just need a look
	const flat = (s) => String(s).replace(/\s+/g, " ").trim(), all = flat(pages.map((p) => p.text).join(" "));
	if (control.transcribe) for (const f of facts) for (const part of flat(f.quote ?? "").split(/\s*(?:\.\.\.|…)\s*/))
		if (part && !all.includes(part)) console.warn(`Check ${f.id}: its quote isn't in the transcription: "${part}"`);

	const front = `---\n${yaml.dump({ ...data, date: undefined }, { lineWidth: -1, skipInvalid: true })}date: ${data.date.toISOString().slice(0, 10)}\n---\n`;
	const showPictures = !data.hide_images && !control.copyrighted;
	const parts = excerpts ? [control.copyrighted && "*This paper is copyrighted, so only excerpts are shown.*", control.notes, EXCERPTS]
		: control.copyrighted ? ["*This paper is copyrighted, so only a summary is shown.*", summary, control.notes] : [intro.trim(), control.notes];
	if (control.transcribe && !data.hide_transcription && !control.copyrighted) parts.push("## Transcription", ...pages.flatMap((p) =>
		[`### Page ${p.number}`, p.text]));
	// All the thumbnails go together at the bottom, with the transcribed ones labelled by page
	const label = new Map(pages.map((p) => [p.picture, `Page ${p.number}`])), gallery = control.transcribe ? used : pictures;
	const thumbnail = (p) => label.has(p) ? `<figure style="display: inline-block; margin: 0 0.5em 1em 0">${picture(p, label.get(p))}<figcaption>${label.get(p)}</figcaption></figure>` : picture(p, p);
	if (facts.length) parts.push(factsSection(control.copyrighted ? facts.map((f) => ({ ...f, quote: undefined })) : facts, people));
	if (showPictures && gallery.length) parts.push("## Pictures", gallery.map(thumbnail).join("\n"));
	const body = parts.filter(Boolean).join("\n\n") + "\n";
	// Eleventy runs Markdown through Nunjucks, which would act on these
	if (/\{\{|\{%|\{#/.test(body + (excerpts ?? ""))) stop("The page has {{, {% or {# in it, which the site would treat as template code. Put a space between the two characters.");

	const html = markdownIt({ html: true, linkify: false, typographer: true }).render(body)
		.replace(EXCERPTS, () => `<!-- excerpts -->\n${excerpts}\n<!-- /excerpts -->`);
	if (!dryRun) fs.writeFileSync(path.join(dir, "index.html"), page(data, html));
	console.log(`${dryRun ? "Would build" : "Built"} ${dir}/index.html: ${control.transcribe ? `${pages.length} pages transcribed` : excerpts ? "excerpts" : `${pictures.length} pictures, not transcribed`}, ${facts.length} facts${control.copyrighted ? `, copyrighted: ${excerpts ? "excerpts" : "summary"} only` : ""}`);
	return { data, sitePage: withChecksum(front.replace(/^---\n/, `---\n# Made by genealogy/bin/process-scan.mjs from ${dir}. Make changes there.\n`) + html) };
}

// The site's page carries a checksum of itself, so an edit made by hand is noticed rather than lost
const sum = (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
const withChecksum = (text) => text.replace(/^---\n/, `---\n# checksum: ${sum(text)}\n`);
const untouched = (text) => {
	const m = text.match(/^---\n# checksum: (\w+)\n/);
	return !!m && sum(text.replace(m[0], "---\n")) === m[1];
};

// The page that stands alone on Cloudflare, with the site's styles and full addresses for its links
function page(data, content) {
	const html = content.replaceAll('href="/', `href="${SITE}/`).replaceAll(`"${PICTURES}/${scan}/`, '"');
	const date = data.date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
	return `<!doctype html>
<html lang="en">
${pictureList(pictures)}
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(data.title)}</title>
<style>
${fs.readFileSync("css/custom.css", "utf8")}
</style>
</head>
<body>
<header>
<h1 id="nav-title"><a href="${SITE}/">Wabbitinc</a></h1>
</header>
<main id="main">
<h1 class="h1-post">${esc(data.title)}</h1>
<p class="lifespan">${data.author ? `By ${esc(data.author)}<br>` : ""}Scanned ${date}</p>
${html}</main>
</body>
</html>
`;
}

// ---------- Publishing ----------
function publish() {
	const onSite = path.join(siteDir, "index.html");
	const old = ["index.md", "transcription.md", "images.html"].filter((f) => fs.existsSync(path.join(siteDir, f)));
	if (old.length) stop(`${siteDir} still has ${old.join(", ")} from the old process, which index.html takes the place of. Remove them first.`);
	if (fs.existsSync(onSite) && !flags.includes("--force") && !untouched(fs.readFileSync(onSite, "utf8")))
		stop(`${onSite} has been edited by hand.\nMove any edits into control.yml or transcription.md in ${dir}, then use --force.`);

	const { copyrighted } = readControl();
	if (!dryRun && !copyrighted) thumbs();
	const { data, sitePage } = build();
	// For a copyrighted paper, the page is the only file that goes, whatever else is in the folder.
	// Hidden pictures stay here. Nothing is deleted from Cloudflare.
	const only = ["--include", "/index.html"], exclude = ["*.md", "*.yml", ".DS_Store", "_to_delete/**", ...(data.hide_images ? ["*.jpeg"] : [])];
	execFileSync("rclone", ["copy", "-v", ...(dryRun ? ["--dry-run"] : []), ...(copyrighted ? only : exclude.flatMap((e) => ["--exclude", e])), dir, `${BUCKET}/${scan}`], { stdio: "inherit" });
	if (dryRun) return console.log(`Would write ${onSite}`);
	fs.mkdirSync(siteDir, { recursive: true });
	fs.writeFileSync(onSite, sitePage);
	console.log(`Uploaded to ${PICTURES}/${scan}/index.html\nWrote ${onSite}`);
}

({ thumbs, build, publish })[command]();
