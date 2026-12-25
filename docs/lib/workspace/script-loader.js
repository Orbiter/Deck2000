"use strict";

const loadWorkspaceScript = (() => {
	const base = document.currentScript.src;
	const requests = new Map();
	return (path, attributes = {}) => {
		const { href, pathname } = new URL(path, base);
		if (!requests.has(href)) {
			const script = document.createElement("script");
			script.src = href;
			for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
			requests.set(href, new Promise((resolve, reject) => {
				script.onload = resolve;
				script.onerror = () => {
					requests.delete(href);
					script.remove();
					reject(new Error(`Unable to load ${pathname.split("/").at(-1)}. Try again.`));
				};
				document.head.append(script);
			}));
		}
		return requests.get(href);
	};
})();

async function loadWorkspaceScripts(...paths) {
	for (const path of paths) await loadWorkspaceScript(path);
}
