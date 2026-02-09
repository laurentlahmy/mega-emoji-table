const fs = require("fs");
const path = require("path");
const animatedMetadata = require("../inputs/xsalazar-fluent-emoji/metadata.json");

const animatedMetadata_array = Object.values(animatedMetadata);

// Configuration
const inputFile = "../inputs/emojibase/data.raw.2.json";
const outputFile = "../outputs/new.data.raw.json";

// Read JSON file
function readJSON(filename) {
	try {
		const data = fs.readFileSync(filename, "utf8");
		return JSON.parse(data);
	} catch (error) {
		console.error(`Error reading file ${filename}:`, error.message);
		process.exit(1);
	}
}

// Write JSON file
function writeJSON(filename, data) {
	try {
		fs.writeFileSync(filename, JSON.stringify(data, null, 2), "utf8");
		console.log(`Successfully wrote to ${filename}`);
	} catch (error) {
		console.error(`Error writing file ${filename}:`, error.message);
		process.exit(1);
	}
}

// Modify the object - customize this function for your needs
function modifyObject(obj) {
	// obj.filter((item) => item?.label && item.?tags);
	obj.forEach((item) => {
		delete item?.hexcode;
		delete item?.text;
		delete item?.type;
		delete item?.version;
		delete item?.skins;
		// find the animatedMetadata object
		const animatedMetadata_item = animatedMetadata_array.filter((a) => a.cldr === item.label);

		console.log("-> ", { l: item.label, animatedMetadata_item }, "");

		item.styles = {
			// animated: `prettyfeedback:fluent_animated:${item.label}`,
			"3D": `lobehub:3d:${item.label}`,
			modern: `lobehub:modern:${item.label}`,
			flat: `lobehub:flat:${item.label}`,
			mono: `iconify:high_contrast:${item.label}`,
			system: item.emoji,
		};
	});
	return obj;
}

// Main execution
function main() {
	console.log(`Reading from ${inputFile}...`);
	const data = readJSON(inputFile);

	console.log("Modifying object...");
	const modifiedData = modifyObject(data);

	console.log(`Writing to ${outputFile}...`);
	writeJSON(outputFile, modifiedData);

	console.log("Done!");
}

main();
