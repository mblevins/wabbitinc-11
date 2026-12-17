import { plainName } from "../../../_config/genealogy.js";

export default {
	layout: "layouts/person.njk",
	permalink: "/Genealogy/persons/{{ page.fileSlug }}/",
	eleventyComputed: { title: (data) => plainName(data.name) },
};
