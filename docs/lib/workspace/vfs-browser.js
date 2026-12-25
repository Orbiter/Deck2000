"use strict";

// Inline paths inherit the same stroke, size and theme as the library controls.
const vfsIconPaths = {
	folder: "M2 6a2 2 0 0 1 2-2h6l3 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20",
	file: "M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6M9 16h6",
	image: "M3 4H21V20H3ZM3 17l6-6 4 4 3-3 5 5M15 8h1",
	edit: "M4 16 17 3l4 4-13 13-5 1ZM14 6l4 4",
	rename: "M8 3h8M12 3v18M8 21h8M8 8H2v8h6M16 8h6v8h-6",
	delete: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
	upload: "M4 17v4h16v-4M12 16V3M6 9l6-6 6 6",
	download: "M4 17v4h16v-4M12 16V3M6 10l6 6 6-6"
};

function vfsIcon(name) {
	const ns = "http://www.w3.org/2000/svg";
	const icon = document.createElementNS(ns, "svg");
	icon.setAttribute("viewBox", "0 0 24 24");
	icon.setAttribute("aria-hidden", "true");
	icon.dataset.icon = name;
	const path = document.createElementNS(ns, "path");
	path.setAttribute("d", vfsIconPaths[name]);
	icon.append(path);
	return icon;
}

function updateVfsCount(entries) {
	const count = entries.filter(entry => entry && !entry.endsWith("/")).length;
	const badge = document.getElementById("count");
	badge.textContent = count + (count === 1 ? " file" : " files");
	badge.hidden = false;
}

function buildVfsTree(entries, directory = "/") {
	const root = { name: "/", path: directory, type: "folder", children: new Map() };

	entries.forEach((entry) => {
		if (!entry) return;
		const isDir = entry.endsWith("/");
		const parts = entry.split("/").filter(Boolean);
		let current = root;
		let currentPath = directory;

		parts.forEach((part, index) => {
			const isLast = index === parts.length - 1;
			const partIsDir = isLast ? isDir : true;
			const nextPath = `${currentPath}${part}${partIsDir ? "/" : ""}`;
			if (!current.children.has(part)) {
				current.children.set(part, {
					name: part,
					path: nextPath,
					type: partIsDir ? "folder" : "file",
					children: new Map()
				});
			}
			const child = current.children.get(part);
			if (partIsDir) {
				child.type = "folder";
			} else if (isLast) {
				child.type = "file";
			}
			current = child;
			currentPath = nextPath;
		});
	});

	return root;
}

function sortedVfsChildren(node) {
	return Array.from(node.children.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function vfsImageType(path) {
	const format = /\.(png|svg|jpe?g|gif|webp)$/i.exec(path)?.[1].toLowerCase();
	if (format) return format === "svg" ? "image/svg+xml" : "image/" + (format === "jpg" ? "jpeg" : format);
}

function downloadVfsBlob(blob, name) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function vfsDownloadBlob(vfs, path) {
	const contents = await vfs.getasync(path);
	const type = typeof contents === "string" ? "text/plain" : "application/octet-stream";
	return new Blob([contents], { type });
}

async function downloadVfsFile(vfs, path) {
	downloadVfsBlob(await vfsDownloadBlob(vfs, path), vfs.baseName(path));
}

async function importDroppedVfsFolder(vfs, parent, directory) {
	const entries = [];
	async function collect(folder, prefix) {
		const reader = folder.createReader();
		// A directory reader can return multiple batches, including on Chromium.
		while (true) {
			const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
			if (!batch.length) break;
			for (const child of batch) {
				const path = prefix + child.name;
				if (child.isDirectory) {
					entries.push({ path: path + "/", value: "" });
					await collect(child, path + "/");
				} else {
					const file = await new Promise((resolve, reject) => child.file(resolve, reject));
					const bytes = new Uint8Array(await file.arrayBuffer());
					entries.push({ path, value: vfs.fileSystem.fileValue(bytes) });
				}
			}
		}
	}
	await collect(directory, "");
	return vfs.addFolderTree(directory.name, entries, { parent });
}
