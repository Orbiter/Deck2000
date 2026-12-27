"use strict";

// Keep VFS addresses absolute in storage and actions. Only labels are relative to the editor root.
class StudioWorkspace {
	constructor({ studioRoot = "/" }) {
		if (!DeckFiles.canonical(studioRoot) || !studioRoot.endsWith("/")) {
			throw new Error("The editor needs an absolute root directory ending in /.");
		}
		this.root = studioRoot;
	}

	contains(path) {
		return DeckFiles.canonical(path) && path.startsWith(this.root);
	}

	label(path) {
		return "/" + path.slice(this.root.length);
	}
}
