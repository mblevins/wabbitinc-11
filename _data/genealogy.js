import { load, buildModel } from "../_config/genealogy.js";

// Everything the genealogy templates need, as `genealogy`.
// Drafts, such as the example files, only appear when previewing locally.
export default function () {
	const model = buildModel(load({ includeDrafts: process.env.ELEVENTY_RUN_MODE !== "build" }));
	if (model.errors.length) throw new Error("Problems in the genealogy files:\n- " + model.errors.join("\n- "));
	return model;
}
