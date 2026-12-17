export default {
	layout: "layouts/scanned.njk",
	// Scans keep the addresses they had before they moved to this folder.
	permalink: "/scans/{{ page.fileSlug }}/",
	tags: ["GenealogyScans"],
};
