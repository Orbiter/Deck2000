"use strict";

window.addEventListener("DOMContentLoaded", () => {
	const finderList = document.getElementById("finder-list");
	const finderEmpty = document.getElementById("finder-empty");
	const createFolderButton = document.getElementById("finder-create-folder");
	const uploadButton = document.getElementById("finder-upload-button");
	const uploadZipButton = document.getElementById("finder-upload-zip");
	const uploadInput = document.getElementById("finder-upload-input");
	const status = document.getElementById("finder-status");
	const previewTitle = document.getElementById("finder-preview-title");
	const previewBody = document.getElementById("finder-preview-body");
	const renameDialog = document.getElementById("finder-rename");
	const renameTitle = document.getElementById("finder-rename-title");
	const renameLabel = document.getElementById("finder-rename-label");
	const renameName = document.getElementById("finder-rename-name");
	const renameError = document.getElementById("finder-rename-error");
	const renameCancel = document.getElementById("finder-rename-cancel");
	const renameSubmit = document.getElementById("finder-rename-submit");
	const expandedPaths = new Set(["/"]);
	let selectedPath = null;
	let activeDropTarget = null;
	let refreshRequest = 0;
	let previewRequest = 0;
	let previewImageUrl;
	let preparedDrag, dragUrl;
	let pendingUpload;
	let uploading = false;
	let renamePath;
	let renaming = false;
	const escapeHtml = (value) =>
		String(value)
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;");

	const renderHighlighted = (text, languageHint) => {
		if (window.hljs && typeof window.hljs.highlight === "function") {
			try {
				if (languageHint) {
					return window.hljs.highlight(text, { language: languageHint }).value;
				}
				return window.hljs.highlightAuto(text).value;
			} catch (error) {
				return escapeHtml(text);
			}
		}
		return escapeHtml(text);
	};

	const setStatus = (message, isError = false) => {
		status.textContent = message;
		status.dataset.error = String(isError);
	};

	const pageSettings = {
		async read() {
			const vfs = await window.vfsReady;
			try { return await vfs.get("explorer.view"); }
			catch (error) { if (error !== "Key not found") throw error; }
		},
		async save(changes) {
			try {
				const vfs = await window.vfsReady;
				await vfs.update("explorer.view", view => ({ ...view, ...changes }));
			} catch (error) {
				setStatus("Could not save Explorer settings. " + (error.message || error), true);
			}
		}
	};

	const validEntryName = name => name.length > 0 && name !== "." && name !== ".." && !/[/\\\x00-\x1f\x7f]/.test(name);

	const createRowAction = (action, title) => {
		const button = document.createElement("button");
		button.type = "button";
		button.dataset.action = action;
		button.draggable = false;
		button.title = title;
		button.setAttribute("aria-label", title);
		button.className = "file-action";
		button.appendChild(vfsIcon(action));
		return button;
	};

	const renderTree = (node, container) => {
		const nodes = sortedVfsChildren(node);

		nodes.forEach((child) => {
			const isExpanded = expandedPaths.has(child.path);
			const isFile = child.type === "file";
			const li = document.createElement("li");
			li.dataset.path = child.path;
			li.dataset.kind = child.type;

			const row = document.createElement("div");
			row.setAttribute("draggable", "true");
			row.dataset.dragPath = child.path;
			if (selectedPath === child.path) {
				row.dataset.selected = "true";
			}

			if (child.type === "folder") {
				const toggle = document.createElement("button");
				toggle.type = "button";
				toggle.dataset.action = "toggle";
				toggle.setAttribute("draggable", "false");
				toggle.setAttribute("aria-expanded", String(isExpanded));
				toggle.setAttribute("aria-label", isExpanded ? "Collapse folder" : "Expand folder");
				row.appendChild(toggle);
				row.dataset.dropPath = child.path;
			} else {
				const spacer = document.createElement("span");
				spacer.setAttribute("aria-hidden", "true");
				spacer.dataset.role = "toggle-spacer";
				row.appendChild(spacer);
			}

			row.appendChild(vfsIcon(!isFile ? "folder" : vfsImageType(child.path) ? "image" : "file"));

			const name = document.createElement(isFile ? "button" : "span");
			name.textContent = child.name;
			name.dataset.role = "name";
			if (isFile) {
				name.type = "button";
				name.dataset.action = "preview";
				name.draggable = true;
				name.setAttribute("aria-controls", "finder-preview");
				if (selectedPath === child.path) name.setAttribute("aria-current", "true");
				const details = document.createElement("div");
				details.dataset.role = "file-details";
				const size = document.createElement("span");
				size.dataset.role = "file-size";
				details.append(name, size);
				row.appendChild(details);
			} else {
				row.appendChild(name);
			}

			const actions = document.createElement("span");
			actions.dataset.role = "actions";

			if (isFile) {
				actions.appendChild(createRowAction("edit", "Edit " + child.name));
			} else {
				const upload = createRowAction("upload", `Upload files to ${child.path}`);
				upload.disabled = uploading;
				actions.appendChild(upload);
			}

			actions.appendChild(createRowAction("rename", "Rename " + child.name));
			actions.appendChild(
				createRowAction("download", isFile ? "Download file" : "Download folder as ZIP")
			);
			actions.appendChild(createRowAction("delete", "Delete"));

			row.appendChild(actions);
			li.appendChild(row);

			if (child.type === "folder" && isExpanded) {
				const nestedList = document.createElement("ul");
				renderTree(child, nestedList);
				li.appendChild(nestedList);
			}

			container.appendChild(li);
		});
	};

	const sizeUnits = ["B", "KiB", "MiB", "GiB", "TiB"];
	const sizeNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
	const updateFileSize = async (vfs, label) => {
		try {
			const path = label.closest("li").dataset.path;
			const { size } = await vfs.fileSystem.stat(path);
			let value = size;
			let unit = 0;
			while (value >= 1024 && unit < sizeUnits.length - 1) {
				value /= 1024;
				unit++;
			}
			label.textContent = `${sizeNumber.format(value)} ${sizeUnits[unit]}`;
			label.title = `${sizeNumber.format(size)} ${size === 1 ? "byte" : "bytes"}`;
		} catch {
			label.textContent = "—";
			label.removeAttribute("title");
		}
	};

	const loadVisibleFileSizes = async (vfs, request) => {
		// Only read metadata for expanded rows, one file at a time for legacy binary entries.
		for (const label of finderList.querySelectorAll('[data-role="file-size"]')) {
			if (request !== refreshRequest) return;
			await updateFileSize(vfs, label);
		}
	};

	const refreshView = async (restore, refreshPreview = false) => {
		const request = ++refreshRequest;
		const vfs = await window.vfsReady;
		const entries = await vfs.ls("/");
		if (request !== refreshRequest) return;

		updateVfsCount(entries);
		const tree = buildVfsTree(entries);
		if (restore) {
			if (Array.isArray(restore.expandedFolders)) {
				expandedPaths.clear();
				for (const path of restore.expandedFolders) {
					if (typeof path !== "string") continue;
					let node = tree;
					for (const part of path.split("/").filter(Boolean)) node = node?.children.get(part);
					if (node?.type === "folder" && node.path === path) expandedPaths.add(path);
				}
			}
			if (typeof restore.selectedFile === "string" && restore.selectedFile.startsWith("/") &&
				!restore.selectedFile.endsWith("/") && entries.includes(restore.selectedFile.slice(1))) {
				selectedPath = restore.selectedFile;
				updatePreview(selectedPath);
			}
		}
		if (refreshPreview && selectedPath) {
			if (entries.includes(selectedPath.slice(1))) updatePreview(selectedPath);
			else {
				selectedPath = null;
				showPreviewPlaceholder();
				pageSettings.save({ selectedFile: null });
			}
		}
		const isRootExpanded = expandedPaths.has("/");

		const rootItem = document.createElement("li");
		rootItem.dataset.path = "/";
		rootItem.dataset.kind = "folder";
		const rootRow = document.createElement("div");
		rootRow.draggable = true;
		rootRow.dataset.dragPath = rootRow.dataset.dropPath = "/";
		rootRow.dataset.root = "true";

		const rootToggle = document.createElement("button");
		rootToggle.type = "button";
		rootToggle.dataset.action = "toggle";
		rootToggle.setAttribute("draggable", "false");
		rootToggle.setAttribute("aria-expanded", String(isRootExpanded));
		rootToggle.setAttribute("aria-label", isRootExpanded ? "Collapse folder" : "Expand folder");
		rootRow.appendChild(rootToggle);

		rootRow.appendChild(vfsIcon("folder"));
		const rootName = document.createElement("span");
		rootName.textContent = "/";
		rootName.dataset.role = "name";
		rootRow.appendChild(rootName);
		const rootActions = document.createElement("span");
		rootActions.dataset.role = "actions";

		rootActions.appendChild(createRowAction("download", "Download folder as ZIP"));
		rootRow.appendChild(rootActions);

		rootItem.appendChild(rootRow);

		if (isRootExpanded) {
			const nestedList = document.createElement("ul");
			renderTree(tree, nestedList);
			rootItem.appendChild(nestedList);
		}

		preparedDrag = null;
		const focusedFile = document.activeElement?.closest('#finder-list [data-action="preview"]')?.closest("li").dataset.path;
		finderList.replaceChildren(rootItem);
		if (focusedFile) {
			finderList.querySelector(`li[data-path="${CSS.escape(focusedFile)}"] [data-action="preview"]`)?.focus({ preventScroll: true });
		}
		finderEmpty.style.display = entries.length ? "none" : "block";
		void loadVisibleFileSizes(vfs, request);
	};

	const previewPlaceholder = previewBody.firstElementChild;
	const releasePreview = () => {
		if (!previewImageUrl) return;
		URL.revokeObjectURL(previewImageUrl);
		previewImageUrl = undefined;
	};

	const showPreviewPlaceholder = () => {
		releasePreview();
		previewTitle.textContent = "Preview";
		previewBody.replaceChildren(previewPlaceholder);
	};

	const extensionToLanguage = (name) => {
		const match = name.toLowerCase().match(/\.([a-z0-9]+)$/);
		if (!match) return null;
		const ext = match[1];
		const map = {
			ino: "cpp",
			js: "javascript",
			mjs: "javascript",
			cjs: "javascript",
			ts: "typescript",
			jsx: "javascript",
			tsx: "typescript",
			json: "json",
			md: "markdown",
			txt: "plaintext",
			html: "xml",
			htm: "xml",
			css: "css",
			yml: "yaml",
			yaml: "yaml",
			sh: "bash",
			bash: "bash",
			py: "python",
			rs: "rust",
			go: "go",
			java: "java",
			c: "c",
			h: "c",
			cpp: "cpp",
			hpp: "cpp"
		};
		return map[ext] || null;
	};

	const updatePreview = async (path) => {
		const request = ++previewRequest;
		const fileName = path.split("/").pop() || "";
		releasePreview();
		previewTitle.textContent = fileName;
		previewBody.textContent = "Loading preview…";
		const current = () => request === previewRequest && path === selectedPath;

		try {
			const vfs = await window.vfsReady;
			const contents = await vfs.getasync(path);
			if (!current()) return;
			const imageType = vfsImageType(path);
			if (imageType) {
				const image = document.createElement("img");
				image.className = "vfs-image-preview";
				image.alt = fileName;
				image.src = previewImageUrl = URL.createObjectURL(new Blob([contents], { type: imageType }));
				await image.decode();
				if (current()) previewBody.replaceChildren(image);
				return;
			}
			if (typeof contents !== "string") {
				previewBody.textContent = "Binary file. Choose Edit to view or change individual bytes in hexadecimal.";
				return;
			}
			const languageHint = extensionToLanguage(fileName);
			await DeckResources.script("lib/workspace/highlight.min.js").catch(() => {});
			if (!current()) return;
			const highlighted = renderHighlighted(contents.slice(0, 100000), languageHint);
			const languageClass = languageHint ? ` language-${languageHint}` : "";
			previewBody.innerHTML = `<pre><code class="hljs${languageClass}">${highlighted}</code></pre>`;
			if (contents.length > 100000) previewBody.append("Preview limited to 100,000 characters.");
		} catch (error) {
			if (!current()) return;
			releasePreview();
			previewBody.textContent = `Unable to load file preview. ${error.message || error}`;
		}
	};

	const selectFile = (row, path) => {
		finderList.querySelector('[data-selected="true"]')?.removeAttribute("data-selected");
		finderList.querySelector('[aria-current="true"]')?.removeAttribute("aria-current");
		selectedPath = path;
		pageSettings.save({ selectedFile: path });
		row.dataset.selected = "true";
		row.querySelector('[data-role="name"]').setAttribute("aria-current", "true");
		updatePreview(path);
	};

	function updateMovedPaths(source, target) {
		if (source === target) return;
		const isFolder = source.endsWith("/");
		const changes = {};
		const movedFolders = isFolder ? [...expandedPaths].filter(folder => folder.startsWith(source)) : [];
		for (const folder of movedFolders) {
			expandedPaths.delete(folder);
			expandedPaths.add(target + folder.slice(source.length));
		}
		if (movedFolders.length) changes.expandedFolders = [...expandedPaths];
		if (selectedPath === source || (isFolder && selectedPath?.startsWith(source))) {
			selectedPath = target + selectedPath.slice(source.length);
			changes.selectedFile = selectedPath;
			updatePreview(selectedPath);
		}
		if (Object.keys(changes).length) {
			return pageSettings.save(changes);
		}
	}

	const openEditor = createVfsEditor({
		onStatus: setStatus,
		async onSaved(path) {
			preparedDrag = null;
			if (selectedPath === path) updatePreview(path);
			const label = finderList.querySelector(`li[data-path="${CSS.escape(path)}"] [data-role="file-size"]`);
			if (label) await updateFileSize(await window.vfsReady, label);
		}
	});

	renameCancel.addEventListener("click", () => renameDialog.close());
	renameDialog.addEventListener("cancel", event => { if (renaming) event.preventDefault(); });
	renameDialog.querySelector("form").addEventListener("submit", async event => {
		event.preventDefault();
		if (renaming || !renameDialog.open) return;
		const path = renamePath;
		const isFolder = path.endsWith("/");
		const kind = isFolder ? "folder" : "file";
		const entry = isFolder ? path.slice(0, -1) : path;
		const name = renameName.value;
		renameError.textContent = "";
		if (!name.trim() || !validEntryName(name)) {
			renameError.textContent = "Enter a valid " + kind + " name without a path.";
			renameName.focus();
			return;
		}
		const target = entry.slice(0, entry.lastIndexOf("/") + 1) + name + (isFolder ? "/" : "");
		if (target === path) {
			renameDialog.close();
			return;
		}
		renaming = renameName.readOnly = renameCancel.disabled = renameSubmit.disabled = true;
		try {
			const vfs = await window.vfsReady;
			await vfs.fileSystem.mv(path, target, { overwrite: false });
		} catch (error) {
			const collision = ["EEXIST", "EISDIR", "ENOTDIR"].includes(error?.code);
			renameError.textContent = collision ? "That name is already in use in this folder."
				: error?.message || "Unable to rename the " + kind + ".";
			renameName.focus();
			return;
		} finally {
			renaming = renameName.readOnly = renameCancel.disabled = renameSubmit.disabled = false;
		}
		renameDialog.close();
		await updateMovedPaths(path, target);
		setStatus("Renamed to " + name + ".");
		try {
			await refreshView();
			if (document.activeElement === document.body) {
				const control = isFolder ? '[data-action="toggle"]' : '[data-role="name"]';
				finderList.querySelector(`li[data-path="${CSS.escape(target)}"] > div > ${control}`)?.focus();
			}
		} catch (error) {
			setStatus("Renamed to " + name + ". Unable to refresh the file list. " + (error?.message || error), true);
		}
	});

	document.getElementById("finder-create-file").addEventListener("click", async () => {
		const name = window.prompt("File name")?.trim();
		if (!name) return;
		if (!validEntryName(name)) return setStatus("Enter a valid file name without a path.", true);
		try {
			const vfs = await window.vfsReady;
			const path = "/" + name;
			await vfs.fileSystem.write(path, "", { exclusive: true });
			expandedPaths.add("/");
			selectedPath = path;
			pageSettings.save({ selectedFile: path, expandedFolders: [...expandedPaths] });
			await refreshView(null, true);
			await openEditor(path);
		} catch (error) {
			setStatus(error.code === "EEXIST" ? "That name is already in use." : (error.message || error), true);
		}
	});

	createFolderButton.addEventListener("click", async () => {
		const name = window.prompt("Folder name");
		if (!name) return;
		const trimmed = name.trim().replace(/^\/+|\/+$/g, "");
		if (!validEntryName(trimmed)) {
			setStatus("Enter a valid folder name without a path.", true);
			return;
		}
		const path = `/${trimmed}/`;
		try {
			const vfs = await window.vfsReady;
			await vfs.fileSystem.mkdir(path);
		} catch (error) {
			setStatus(error?.code === "EEXIST" ? `A file or folder named “${trimmed}” already exists.`
				: `Unable to create folder: ${error?.message || error}`, true);
			return;
		}
		expandedPaths.add("/");
		expandedPaths.add(path);
		pageSettings.save({ expandedFolders: [...expandedPaths] });
		setStatus(`Created folder ${path}.`);
		try { await refreshView(); }
		catch (error) { setStatus(`Created folder ${path}. Unable to refresh the file list. ${error?.message || error}`, true); }
	});

	function chooseUpload(folder, button, zipOnly = false) {
		if (uploading) return;
		pendingUpload = { folder, button, zipOnly };
		uploadInput.value = "";
		uploadInput.multiple = !zipOnly;
		if (zipOnly) uploadInput.accept = ".zip,application/zip,application/x-zip-compressed";
		else uploadInput.removeAttribute("accept");
		uploadInput.click();
	}

	uploadButton.addEventListener("click", () => chooseUpload("/", uploadButton));
	uploadZipButton.addEventListener("click", () => chooseUpload("/", uploadZipButton, true));

	uploadInput.addEventListener("change", (event) => {
		const files = Array.from(event.target.files);
		if (!files.length || !pendingUpload || uploading) return;
		const { folder, button, zipOnly } = pendingUpload;
		pendingUpload = undefined;
		void uploadFiles(folder, files, { button, zipOnly });
	});

	async function uploadFiles(folder, items, { button, zipOnly, failures = [] } = {}) {
		const total = items.length + failures.length;
		const includesFolders = items.some(item => item.isDirectory);
		const importedFolders = [];
		uploading = uploadButton.disabled = uploadZipButton.disabled = true;
		for (const action of finderList.querySelectorAll('[data-action="upload"]')) action.disabled = true;
		let uploaded = 0;
		let lastImport;
		try {
			const vfs = await window.vfsReady;
			for (const file of items) {
				try {
					if (file.isDirectory) {
						setStatus(`Importing folder ${file.name} into ${folder}…`);
						const path = await importDroppedVfsFolder(vfs, folder, file);
						importedFolders.push(path);
						expandedPaths.add(path);
						uploaded++;
						continue;
					}
					// The toolbar supports ZIP extraction. A folder upload stores the selected files as they are.
					if (zipOnly) {
						setStatus(`Extracting ${file.name}…`);
						lastImport = await vfs.archive.importFolder(file);
						expandedPaths.add(vfs.parentDir(lastImport.slice(0, -1)));
						expandedPaths.add(lastImport);
					} else {
						setStatus(`Uploading ${file.name} to ${folder}…`);
						if (!validEntryName(file.name)) {
							throw new Error("Invalid file name.");
						}
						const path = folder + file.name;
						await vfs.fileSystem.write(path, new Uint8Array(await file.arrayBuffer()), { exclusive: true });
						if (selectedPath === path) updatePreview(path);
					}
					uploaded++;
				} catch (error) {
					const reason = error?.code === "EEXIST" ? "That name already exists in this folder." : error?.message || error;
					failures.push(`${file.name}: ${reason}`);
				}
			}
			if (uploaded) {
				expandedPaths.add(folder);
				pageSettings.save({ expandedFolders: [...expandedPaths] });
				await refreshView();
			}
			if (failures.length) setStatus(`Uploaded ${uploaded} of ${total}. ${failures.join(" · ")}`, true);
			else if (includesFolders && total === 1) setStatus(`Imported folder ${importedFolders[0]}`);
			else if (includesFolders) setStatus(`Imported ${uploaded} items into ${folder}. Folders: ${importedFolders.join(", ")}`);
			else if (lastImport && total === 1) setStatus(`Extracted to ${lastImport}`);
			else if (lastImport) setStatus(`Uploaded ${uploaded} files.`);
			else setStatus(`Uploaded ${uploaded} ${uploaded === 1 ? "file" : "files"} to ${folder}.`);
		} catch (error) {
			setStatus(`Upload failed: ${error?.message || error || "Unknown error."}`, true);
		} finally {
			uploadInput.value = "";
			uploading = uploadButton.disabled = uploadZipButton.disabled = false;
			for (const action of finderList.querySelectorAll('[data-action="upload"]')) action.disabled = false;
			if (button && (document.activeElement === document.body || document.activeElement === uploadInput)) {
				const target = button.dataset.action === "upload"
					? finderList.querySelector(`li[data-path="${CSS.escape(folder)}"] > div [data-action="upload"]`)
					: button;
				target?.focus();
			}
		}
	}

	finderList.addEventListener("keydown", event => {
		if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !event.target.matches('[data-action="preview"]')) return;
		event.preventDefault();
		const files = Array.from(finderList.querySelectorAll('[data-action="preview"]'));
		const next = files[files.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1)];
		if (next) {
			next.click();
			next.scrollIntoView({ block: "nearest", inline: "nearest" });
		}
	});

	finderList.addEventListener("click", async (event) => {
		const row = event.target.closest("li > div");
		if (!row) return;
		const item = row.parentElement;
		const path = item.dataset.path;
		const button = event.target.closest("button[data-action]");
		const action = button?.dataset.action;

		if (!action || action === "preview") {
			if (item.dataset.kind === "file" && !event.target.closest('[data-role="actions"]')) {
				row.querySelector('[data-action="preview"]').focus({ preventScroll: true });
				selectFile(row, path);
			}
			return;
		}

		if (action === "upload") {
			chooseUpload(path, button);
			return;
		}

		if (action === "edit") {
			selectFile(row, path);
			await openEditor(path);
			return;
		}

		if (action === "rename") {
			renamePath = path;
			const isFolder = item.dataset.kind === "folder";
			const entry = isFolder ? path.slice(0, -1) : path;
			renameTitle.textContent = isFolder ? "Rename folder" : "Rename file";
			renameLabel.textContent = isFolder ? "Folder name" : "File name";
			renameError.textContent = "";
			renameName.value = entry.slice(entry.lastIndexOf("/") + 1);
			renameDialog.showModal();
			const extension = renameName.value.lastIndexOf(".");
			renameName.setSelectionRange(0, !isFolder && extension > 0 ? extension : renameName.value.length);
			return;
		}

		const vfs = await window.vfsReady;

		if (action === "toggle") {
			if (expandedPaths.has(path)) {
				expandedPaths.delete(path);
			} else {
				expandedPaths.add(path);
			}
			pageSettings.save({ expandedFolders: [...expandedPaths] });
			await refreshView();
			if (document.activeElement === document.body) {
				finderList.querySelector(`li[data-path="${CSS.escape(path)}"] > div > [data-action="toggle"]`)?.focus();
			}
			return;
		}

		if (action === "delete") {
			const question = path.endsWith("/") ? "Delete " + path + " and all its contents?" : "Delete " + path + "?";
			if (!window.confirm(question)) return;
			try {
				await vfs.deleteTree(path);
			} catch (error) {
				setStatus(`Unable to delete entry: ${error?.message || error}`, true);
				return;
			}
			const changes = {};
			if (path.endsWith("/")) {
				const count = expandedPaths.size;
				for (const folder of expandedPaths) if (folder.startsWith(path)) expandedPaths.delete(folder);
				if (count !== expandedPaths.size) changes.expandedFolders = [...expandedPaths];
			}
			if (selectedPath === path || (path.endsWith("/") && selectedPath?.startsWith(path))) {
				selectedPath = null;
				changes.selectedFile = null;
				showPreviewPlaceholder();
			}
			if (Object.keys(changes).length) pageSettings.save(changes);
			await refreshView();
			return;
		}

		if (action === "download") {
			button.disabled = true;
			try {
				if (path.endsWith("/")) {
					setStatus(`Creating ZIP for ${path}…`);
					const { name, blob } = await vfs.archive.exportFolder(path);
					DeckResources.download(name, blob);
					setStatus(`ZIP ready: ${name}`);
				} else {
					await downloadVfsFile(vfs, path);
				}
			} catch (error) {
				setStatus(`Download failed: ${error?.message || error || "Unknown error."}`, true);
			} finally {
				button.disabled = false;
			}
		}
	});

	const filePane = document.getElementById("finder-files");
	const moveType = "application/x-deck2000-explorer-path";
	const hasFiles = transfer => transfer.files.length > 0 || Array.from(transfer.types).includes("Files") ||
		Array.from(transfer.items || []).some(item => item.kind === "file");
	const folderAt = element => element.closest('li[data-kind="folder"]')?.firstElementChild || finderList.querySelector("[data-root]");

	function highlightDrop(row) {
		if (row === activeDropTarget) return;
		if (activeDropTarget) delete activeDropTarget.dataset.dropTarget;
		activeDropTarget = row;
		if (row) row.dataset.dropTarget = "true";
	}

	// dragstart needs a synchronous payload. Start folder compression on press, never just by hovering.
	function prepareDrag(row) {
		if (!row || preparedDrag?.row === row) return;
		const path = row.dataset.dragPath;
		const item = preparedDrag = { row };
		window.vfsReady.then(async vfs => path.endsWith("/") ? vfs.archive.exportFolder(path)
			: { name: vfs.baseName(path), blob: await vfsDownloadBlob(vfs, path) }).then(result => {
			if (preparedDrag !== item) return;
			item.result = result;
			if (item.waiting) setStatus(`${result.name} is ready. Drag it again to copy it to your computer.`);
		}).catch(error => {
			if (preparedDrag !== item) return;
			preparedDrag = null;
			if (item.waiting) setStatus("Unable to prepare the download: " + (error?.message || error), true);
		});
	}
	for (const type of ["pointerover", "pointerdown", "focusin"]) {
		finderList.addEventListener(type, event => {
			if (event.target.closest('[data-role="actions"], [data-action="toggle"]')) return;
			const row = event.target.closest("[data-drag-path]");
			if (type === "pointerdown" || (!preparedDrag?.waiting && row?.parentElement.dataset.kind === "file")) prepareDrag(row);
		});
	}
	finderList.addEventListener("pointerout", event => {
		const row = preparedDrag?.row;
		if (row && !preparedDrag.waiting && !event.buttons && row.contains(event.target) && !row.contains(event.relatedTarget)) preparedDrag = null;
	});
	// The OS may start reading the URL after dragend.
	function releaseDragUrl() {
		if (dragUrl) {
			const url = dragUrl;
			setTimeout(() => URL.revokeObjectURL(url), 60000);
			dragUrl = undefined;
		}
	}
	window.addEventListener("pagehide", () => { preparedDrag = null; releaseDragUrl(); });
	window.addEventListener("blur", () => { if (!preparedDrag?.waiting) preparedDrag = null; });

	finderList.addEventListener("dragstart", (event) => {
		const row = event.target.closest("[data-drag-path]");
		if (!row) return;
		if (event.target.closest('[data-role="actions"], [data-action="toggle"]')) {
			event.preventDefault();
			return;
		}
		event.dataTransfer.setData(moveType, row.dataset.dragPath);
		event.dataTransfer.effectAllowed = "move";
		prepareDrag(row);
		if (preparedDrag.result) {
			if (preparedDrag.waiting) setStatus("");
			preparedDrag.waiting = false;
			releaseDragUrl();
			const { blob, name } = preparedDrag.result;
			event.dataTransfer.setData("text/plain", row.dataset.dragPath);
			dragUrl = URL.createObjectURL(blob);
			event.dataTransfer.setData("DownloadURL", blob.type + ":" + name.replaceAll(":", "_") + ":" + dragUrl);
			event.dataTransfer.effectAllowed = row.dataset.root ? "copy" : "copyMove";
		} else {
			preparedDrag.waiting = true;
			setStatus(row.dataset.dragPath.endsWith("/") ? "Preparing ZIP for drag-out…" : "Preparing file for drag-out…");
		}
		row.dataset.dragging = "true";
	});

	finderList.addEventListener("dragend", (event) => {
		releaseDragUrl();
		if (!preparedDrag?.waiting) preparedDrag = null;
		const row = event.target.closest("[data-drag-path]");
		if (row) {
			delete row.dataset.dragging;
		}
		highlightDrop(null);
	});

	filePane.addEventListener("dragover", event => {
		const transfer = event.dataTransfer, internal = Array.from(transfer.types).includes(moveType);
		const external = !internal && hasFiles(transfer);
		if (!internal && !external) return;
		event.preventDefault();
		const rootDrag = internal && finderList.querySelector('[data-root][data-dragging]');
		const row = rootDrag || (external && uploading) ? null : folderAt(event.target);
		transfer.dropEffect = row ? (external ? "copy" : "move") : "none";
		highlightDrop(row);
	});

	filePane.addEventListener("dragleave", event => {
		if (!filePane.contains(event.relatedTarget)) highlightDrop(null);
	});

	filePane.addEventListener("drop", async event => {
		const transfer = event.dataTransfer, internal = Array.from(transfer.types).includes(moveType);
		const external = !internal && hasFiles(transfer);
		if (!internal && !external) return;
		event.preventDefault();
		highlightDrop(null);
		const target = folderAt(event.target);
		if (!target) return;
		const destDir = target.dataset.dropPath;
		if (external) {
			if (uploading) return;
			// Capture native files before the drop event's protected data store closes.
			const items = Array.from(transfer.items || []).filter(item => item.kind === "file");
			const entries = [], failures = [];
			for (const item of items) {
				const entry = item.webkitGetAsEntry?.();
				if (entry?.isDirectory) entries.push(entry);
				else {
					const file = item.getAsFile();
					if (file) entries.push(file);
					else failures.push("A dropped file could not be read.");
				}
			}
			await uploadFiles(destDir, items.length ? entries : Array.from(transfer.files), { failures });
			return;
		}
		const srcPath = transfer.getData(moveType);
		if (!srcPath.startsWith("/") || srcPath === "/") return;
		try {
			const vfs = await window.vfsReady;
			const isFolder = srcPath.endsWith("/");
			const destPath = destDir + vfs.baseName(srcPath) + (isFolder ? "/" : "");
			// Explorer paths are literal VFS keys. A move must address the same entry after normalization.
			if ([srcPath, destPath].some(path => vfs.fileSystem.resolvePath("/", path) !== path.replace(/\/$/, ""))) {
				throw new Error("Invalid move path.");
			}
			await vfs.fileSystem.mv(srcPath, destPath, { overwrite: false });
			await updateMovedPaths(srcPath, destPath);
			if (srcPath !== destPath) setStatus(`Moved to ${destPath}.`);
		} catch (error) {
			const collision = ["EEXIST", "EISDIR", "ENOTDIR"].includes(error?.code);
			const reason = collision ? "That name is already in use in the destination folder."
				: error?.code === "EINVAL" ? "Choose a folder outside the folder being moved."
				: error?.message || "The move failed.";
			setStatus(`Unable to move ${srcPath}. ${reason}`, true);
		}
		await refreshView();
	});

	let refreshTimer;
	function refreshSharedFiles() {
		if (refreshTimer) return;
		refreshTimer = setTimeout(() => {
			refreshTimer = undefined;
			refreshView(null, true).catch(error => setStatus("Unable to refresh shared files: " + error.message, true));
		}, 150);
	}

	window.addEventListener("focus", refreshSharedFiles);
	window.vfsReady.then(vfs => vfs.addEventListener("change", refreshSharedFiles)).catch(() => {});
	window.addEventListener("pageshow", event => { if (event.persisted) refreshSharedFiles(); });
	pageSettings.read().then(refreshView).catch(error => setStatus(`Unable to list files: ${error?.message || error}`, true));
});
