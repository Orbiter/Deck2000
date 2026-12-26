"use strict";

async function mountStudio(workspace) {
	const requested = new URLSearchParams(location.search).get("file");
	const studio = document.getElementById("code-studio");
	const tree = document.getElementById("studio-tree");
	const explorer = document.getElementById("studio-explorer");
	const treeScroll = document.getElementById("studio-tree-scroll");
	const treeEmpty = document.getElementById("studio-tree-empty");
	const toggle = document.getElementById("studio-toggle");
	const tablist = document.getElementById("studio-tabs");
	const panel = document.getElementById("studio-panel");
	const host = document.getElementById("studio-editor");
	const empty = document.getElementById("studio-empty");
	const pathLabel = document.getElementById("studio-path");
	const languageLabel = document.getElementById("studio-language");
	const saveGroup = document.getElementById("studio-save-group");
	const saveButton = document.getElementById("studio-save");
	const saveStatus = document.getElementById("studio-save-status");
	const message = document.getElementById("studio-message");
	const reviewDrafts = document.getElementById("studio-review-drafts");
	const draftDialog = document.getElementById("studio-drafts");
	const draftList = document.getElementById("studio-draft-list");
	const menu = document.getElementById("studio-context");
	const menuItems = [...menu.querySelectorAll("button")];
	const narrow = matchMedia("(max-width: 42rem)");

	let openFiles = new Map();
	const fileRows = new Map();
	const expanded = new Set();
	const busyPaths = new Set();
	let active;
	let simulation;
	let selectedPath;
	let context;
	let openRequest = 0;
	let refreshRequest = 0;
	let nextTabId = 0;
	let listedPaths;
	let vfs;
	let editor;
	let emptySession;
	let restoring = true;
	let stateTimer;
	let stateRevision = 0;
	let storedRevision = 0;
	let stateWrite;
	let stateError = "";
	let autosaveWarning;
	let previousSession;
	let savedSession;
	const pendingWrites = new Set();
	function pathWithin(path, root) {
		return path === root || (root.endsWith("/") && path?.startsWith(root));
	}

	function isBusy(path) {
		return Boolean(path && [...busyPaths].some(busy => pathWithin(path, busy) || pathWithin(busy, path)));
	}

	function showMessage(text = "", error = false) {
		if (!text && autosaveWarning) {
			text = autosaveWarning;
			error = true;
		}
		message.textContent = text;
		message.hidden = !text;
		message.toggleAttribute("data-error", error);
	}

	function sessionSnapshot() {
		return {
			version: 1,
			tabs: [...openFiles.values()].map((file) => {
				if (!file.session) return { path: file.path };
				const tab = {
					path: file.path,
					cursor: file.session.selection.getCursor(),
					scrollTop: file.session.getScrollTop(),
					scrollLeft: file.session.getScrollLeft()
				};
				if (file.dirty) {
					tab.base = file.source;
					tab.draft = file.session.getValue();
					tab.binary = file.binary;
				}
				return tab;
			}),
			activePath: active?.path,
			expandedFolders: [...expanded],
			explorerOpen: studio.dataset.explorerOpen === "true"
		};
	}

	function queueSessionSave(immediate = false) {
		if (restoring) return;
		stateRevision += 1;
		if (autosaveWarning) return;
		clearTimeout(stateTimer);
		if (immediate) return persistSession();
		stateTimer = setTimeout(persistSession, 500);
	}

	function persistSession() {
		clearTimeout(stateTimer);
		stateTimer = undefined;
		if (restoring || !vfs) return Promise.resolve(true);
		if (autosaveWarning) return Promise.resolve(![...openFiles.values()].some(file => file.dirty));
		if (stateWrite) return stateWrite;
		stateWrite = (async () => {
			while (storedRevision < stateRevision) {
				const revision = stateRevision;
				try {
					const snapshot = sessionSnapshot();
					savedSession = await writeStudioState(vfs, snapshot, workspace, previousSession);
					// Only the local snapshot describes what this window can replace on its next save.
					previousSession = snapshot;
					storedRevision = revision;
					updateDraftNotice();
					if (stateError) showMessage(active?.error, Boolean(active?.error));
					stateError = "";
				} catch (error) {
					if (error instanceof UnsupportedStudioSessionError) autosaveWarning = error.message;
					stateError = error?.message || "Unable to save the editor session.";
					showMessage(`Could not save the workspace: ${stateError}`, true);
					return false;
				}
			}
			return true;
		})().finally(() => { stateWrite = undefined; });
		return stateWrite;
	}

	function otherDrafts(path) {
		const local = previousSession?.tabs.find(tab => tab.path === path);
		const saved = savedSession?.tabs.find(tab => tab.path === path);
		return studioDrafts(saved).filter(draft => !sameStudioDraft(draft, local));
	}

	function updateDraftNotice() {
		reviewDrafts.hidden = !active || !otherDrafts(active.path).length;
	}

	async function refreshDraftNotice() {
		savedSession = await readStudioState(vfs, workspace);
		updateDraftNotice();
	}

	async function discardOtherDraft(path, draft) {
		if (!window.confirm("Discard this recovery copy? This cannot be undone.")) return;
		draftDialog.close();
		try {
			savedSession = await discardStudioDraft(vfs, workspace, path, draft);
			updateDraftNotice();
		} catch (error) { showMessage(error.message, true); }
	}

	draftDialog.addEventListener("close", () => draftList.replaceChildren());
	reviewDrafts.addEventListener("click", async () => {
		const path = active.path;
		if (!await persistSession() || active?.path !== path) return;
		try {
			await refreshDraftNotice();
			if (active?.path !== path || reviewDrafts.hidden || draftDialog.open) return;
			document.getElementById("studio-drafts-path").textContent = workspace.label(path);
			for (const draft of otherDrafts(path)) {
				const preview = document.createElement("pre");
				preview.textContent = draft.draft || "(Empty draft)";
				const discard = document.createElement("button");
				discard.type = "button";
				discard.className = "btn discard-draft";
				discard.textContent = "Discard this draft";
				discard.addEventListener("click", () => discardOtherDraft(path, draft));
				draftList.append(preview, discard);
			}
			draftDialog.showModal();
		} catch (error) { showMessage(error.message, true); }
	});

	async function restoreSession() {
		const state = await readStudioState(vfs, workspace);
		savedSession = state;
		for (const path of state.expandedFolders) expanded.add(path);
		showExplorer(state.explorerOpen);
		const contents = await Promise.allSettled(state.tabs.map(tab => readVfsSource(vfs, tab.path)));
		let unavailable = false;
		for (const [index, tab] of state.tabs.entries()) {
			const result = contents[index];
			const { text: current, snapshot, binary } = result.status === "fulfilled" ? result.value : {};
			const hasDraft = typeof tab.draft === "string";
			if (current === undefined && !hasDraft) {
				unavailable = true;
				continue;
			}
			const alreadySaved = hasDraft && current === tab.draft && binary === tab.binary;
			const base = hasDraft && !alreadySaved ? tab.base : current;
			await ensureEditor();
			const matches = base === current && (!hasDraft || tab.binary === binary);
			const file = createTab(tab.path, { text: base, snapshot: matches ? snapshot : null, binary: hasDraft ? tab.binary : binary });
			if (hasDraft && !alreadySaved) {
				file.session.setValue(tab.draft);
				updateDirty(file);
				if (!matches) {
					file.error = "The VFS file changed or was removed. Your draft was restored. Save a copy to keep your changes.";
				}
			}
			if (tab.cursor) file.session.selection.moveCursorTo(tab.cursor.row, tab.cursor.column);
			file.session.setScrollTop(tab.scrollTop || 0);
			file.session.setScrollLeft(tab.scrollLeft || 0);
		}
		previousSession = state;
		activate(openFiles.get(state.activePath) || openFiles.values().next().value);
		if (unavailable) showMessage("Some previously open files are no longer available.");
	}

	function selectFile(path) {
		fileRows.get(selectedPath)?.removeAttribute("data-selected");
		selectedPath = path;
		fileRows.get(path)?.setAttribute("data-selected", "");
	}

	function actionButton(entry) {
		const actions = document.createElement("button");
		actions.type = "button";
		actions.className = "file-action studio-file-actions";
		actions.setAttribute("aria-label", "Actions for " + entry.name);
		actions.setAttribute("aria-haspopup", "menu");
		actions.textContent = "⋯";
		return actions;
	}

	function renderTree(node, list) {
		for (const entry of sortedVfsChildren(node)) {
			const item = document.createElement("li");
			const label = document.createElement("span");
			label.textContent = entry.name;

			if (entry.type === "folder") {
				const folder = document.createElement("details");
				const summary = document.createElement("summary");
				const children = document.createElement("ul");
				folder.dataset.path = entry.path;
				folder.open = expanded.has(entry.path);
				summary.title = entry.name;
				summary.append(vfsIcon("folder"), label, actionButton(entry));
				folder.append(summary, children);
				renderTree(entry, children);
				item.append(folder);
			} else {
				const row = document.createElement("div");
				row.dataset.studioFile = entry.path;
				fileRows.set(entry.path, row);
				const name = document.createElement("button");
				name.type = "button";
				name.className = "studio-filename";
				name.title = workspace.label(entry.path);
				name.append(vfsIcon(vfsImageType(entry.path) ? "image" : "file"), label);
				row.append(name, actionButton(entry));
				item.append(row);
			}
			list.append(item);
		}
	}

	async function refreshTree() {
		if (restoring) return;
		const request = ++refreshRequest;
		try {
			const listed = await vfs.ls(workspace.root);
			const paths = listed.filter(path => workspace.contains(workspace.root + path));
			if (request !== refreshRequest) return;
			const snapshot = JSON.stringify(paths);
			if (listedPaths !== snapshot) {
				listedPaths = snapshot;
				updateVfsCount(paths);
				hideMenu();
				fileRows.clear();
				tree.replaceChildren();
				treeEmpty.textContent = "Create a file or folder to get started.";
				treeEmpty.hidden = paths.some(Boolean);
				renderTree(buildVfsTree(paths, workspace.root), tree);
				selectFile(selectedPath);
			}
		} catch {
			if (request === refreshRequest) showMessage("Unable to read the VFS file list.", true);
		}
	}

	function showExplorer(open) {
		studio.dataset.explorerOpen = String(open);
		toggle.setAttribute("aria-expanded", String(open));
		queueSessionSave();
	}

	function updateSaveStatus() {
		saveGroup.hidden = !active?.session;
		if (!active?.session) return;
		const state = active.saving ? "saving" : active.error ? "error" : active.dirty ? "dirty" : "saved";
		saveStatus.dataset.state = state;
		saveStatus.textContent = { saving: "Saving…", error: "Save failed", dirty: "Unsaved", saved: "Saved" }[state];
		saveButton.disabled = active.saving || isBusy(active.path);
	}

	function updateFilebar(file) {
		pathLabel.textContent = workspace.label(file.path);
		pathLabel.title = workspace.label(file.path);
		languageLabel.textContent = file.language;
	}

	function activate(file, focus = false) {
		if (active) {
			active.tab.removeAttribute("data-active");
			active.label.setAttribute("aria-selected", "false");
			active.label.tabIndex = -1;
		}
		active = file;
		simulation?.changed();
		updateDraftNotice();
		panel.hidden = !file;
		empty.hidden = Boolean(file);
		updateSaveStatus();
		showMessage(file?.error, Boolean(file?.error));
		if (!file) {
			editor?.setSession(emptySession);
			panel.removeAttribute("aria-labelledby");
			queueSessionSave(true);
			return;
		}

		file.tab.setAttribute("data-active", "");
		file.label.setAttribute("aria-selected", "true");
		file.label.tabIndex = 0;
		file.tab.scrollIntoView({ block: "nearest", inline: "nearest" });
		panel.setAttribute("aria-labelledby", file.label.id);
		updateFilebar(file);
		selectFile(file.path);
		editor?.setSession(file.session || emptySession);
		if (file.session) editor.resize(true);
		if (focus) {
			if (narrow.matches) showExplorer(false);
			if (file.session) editor.focus();
		}
		queueSessionSave(true);
	}

	function updateDirty(file) {
		file.dirty = file.session.getValue() !== file.savedValue;
		file.tab.toggleAttribute("data-dirty", file.dirty);
		if (active === file) {
			updateSaveStatus();
			simulation?.changed();
		}
		queueSessionSave();
	}

	async function ensureEditor() {
		if (editor) return;
		await loadWorkspaceScripts("vendor/ace-1.45.2/ace.js", "vendor/ace-1.45.2/ext-modelist.js");
		if (editor) return;
		editor = createVfsAceEditor(host);
		emptySession = editor.session;
		editor.textInput.getElement().setAttribute("aria-label", "Code editor");
		new ResizeObserver(() => {
			if (active?.session) editor.resize();
		}).observe(host);
	}

	function createTab(path, { text: source, snapshot, binary }) {
		const { session, language } = createVfsAceSession(path, source, binary);
		const name = vfs.baseName(path);
		const tab = document.createElement("div");
		tab.className = "studio-tab";
		tab.setAttribute("role", "presentation");
		const label = document.createElement("button");
		label.type = "button";
		label.id = `studio-tab-${++nextTabId}`;
		label.className = "studio-tab-label";
		label.title = workspace.label(path);
		label.setAttribute("role", "tab");
		label.setAttribute("aria-controls", panel.id);
		label.setAttribute("aria-selected", "false");
		label.tabIndex = -1;
		const title = document.createElement("span");
		title.textContent = name;
		label.append(title);
		const close = document.createElement("button");
		close.type = "button";
		close.className = "studio-tab-close";
		close.setAttribute("aria-label", `Close ${name}`);
		close.title = "Close tab";
		close.textContent = "×";
		tab.append(label, close);
		tablist.append(tab);
		const file = { path, name, session, language, source, savedValue: session?.getValue(), snapshot, binary, tab, label, title, close };
		openFiles.set(path, file);
		if (session) {
			session.on("change", () => updateDirty(file));
			session.selection.on("changeCursor", () => queueSessionSave());
			session.on("changeScrollTop", () => queueSessionSave());
			session.on("changeScrollLeft", () => queueSessionSave());
		}
		queueSessionSave();
		label.addEventListener("click", () => {
			activate(file, true);
		});
		close.addEventListener("click", () => closeTab(file));
		return file;
	}

	async function openFile(path) {
		if (!workspace.contains(path) || isBusy(path)) return;
		const request = ++openRequest;
		const existing = openFiles.get(path);
		if (existing) {
			activate(existing, true);
			return;
		}

		try {
			const source = await readVfsSource(vfs, path);
			if (isBusy(path) || !fileRows.has(path)) return;
			await ensureEditor();
			if (isBusy(path) || !fileRows.has(path)) return;
			const file = openFiles.get(path) || createTab(path, source);
			if (!active || request === openRequest) activate(file, request === openRequest);
		} catch {
			if (request === openRequest) showMessage("Unable to open the file.", true);
		}
	}

	function removeTab(file) {
		const files = [...openFiles.values()];
		const index = files.indexOf(file);
		if (index === -1) return;
		openFiles.delete(file.path);
		if (active === file) activate(files[index + 1] || files[index - 1], true);
		file.tab.remove();
		file.session?.destroy();
		queueSessionSave(true);
	}

	function closeTab(file) {
		if (file.saving || isBusy(file.path)) return;
		if (file.dirty && !window.confirm(`Close ${file.name} and discard its unsaved changes?`)) return;
		removeTab(file);
	}

	async function saveCopy(file) {
		if (!file) return;
		const target = window.prompt("Save a copy at this absolute path", file.path)?.trim();
		if (!target) return;
		if (!workspace.contains(target) || target.endsWith("/") || openFiles.has(target)) {
			showMessage("Choose a new absolute file path.", true);
			return;
		}
		let write;
		try {
			const bytes = vfsSourceBytes(file.session.getValue(), file.binary);
			write = vfs.fileSystem.write(target, bytes, { exclusive: true });
			pendingWrites.add(write);
			await write;
			await refreshTree();
			await openFile(target);
		} catch (error) {
			showMessage("Could not save copy. " + (error.message || error), true);
		} finally {
			pendingWrites.delete(write);
		}
	}

	async function saveFile(file) {
		if (!file?.dirty || file.saving || isBusy(file.path)) return;
		const value = file.session.getValue();
		file.saving = true;
		file.close.disabled = true;
		if (active === file) {
			showMessage();
			updateSaveStatus();
		}
		let write;
		try {
			write = writeVfsSource(vfs, file, value);
			pendingWrites.add(write);
			file.source = await write;
			file.savedValue = value;
			file.error = "";
		} catch (error) {
			file.error = error?.message || "Unable to save the file.";
		} finally {
			pendingWrites.delete(write);
			file.saving = false;
			file.close.disabled = false;
			updateDirty(file);
			if (active === file) showMessage(file.error, Boolean(file.error));
		}
	}

	function showMenu(target, x, y) {
		const row = target.closest("[data-studio-file]");
		const folder = target.closest("details[data-path]");
		const folderHeader = !row && folder && target.closest("summary")?.parentElement === folder;
		const path = row?.dataset.studioFile || (folderHeader ? folder.dataset.path : undefined);
		if (isBusy(path)) return;
		context = {
			path,
			directory: folder?.dataset.path || workspace.root,
			focusTarget: row?.querySelector(".studio-filename") || folder?.querySelector("summary") || treeScroll
		};
		if (row) selectFile(context.path);
		for (const item of menuItems) {
			const command = item.dataset.command;
			if (command === "rename") item.hidden = !path;
			else item.hidden = row ? command.startsWith("new-") : !command.startsWith("new-");
		}
		menu.setAttribute("aria-label", row ? "File actions" : folderHeader ? "Folder actions" : `Create in ${workspace.label(context.directory)}`);
		menu.hidden = false;
		menu.style.left = `${Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 4))}px`;
		menu.style.top = `${Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 4))}px`;
		menuItems.find(item => !item.hidden).focus();
	}

	function menuForRow(row) {
		const rect = row.getBoundingClientRect();
		showMenu(row, rect.left + 12, rect.bottom);
	}

	function hideMenu(restoreFocus = false) {
		if (menu.hidden) return;
		const target = context?.focusTarget;
		menu.hidden = true;
		context = undefined;
		if (restoreFocus) (target?.isConnected ? target : treeScroll).focus({ preventScroll: true });
	}

	async function createEntry(directory, isDirectory) {
		const entered = window.prompt(`${isDirectory ? "New folder" : "New file"} in ${workspace.label(directory)}\nName:`);
		if (entered === null) return;
		const name = entered.trim();
		if (!name || name === "." || name === ".." || /[/\\\x00-\x1f\x7f]/.test(name)) {
			showMessage("Enter a valid name without a path.", true);
			return;
		}
		const path = directory + name;
		if (isBusy(path) || openFiles.has(path)) {
			showMessage(`An entry named ${name} already exists.`, true);
			return;
		}
		busyPaths.add(path);
		let write;
		try {
			if (!isDirectory) await ensureEditor();
			// These public VFS operations check for both files and folders in the same write transaction.
			write = isDirectory ? vfs.fileSystem.mkdir(path) : vfs.fileSystem.write(path, "", { exclusive: true });
			pendingWrites.add(write);
			await write;
			if (directory !== workspace.root) expanded.add(directory);
			if (isDirectory) {
				expanded.add(path + "/");
				queueSessionSave(true);
			} else {
				openRequest += 1;
				activate(createTab(path, await readVfsSource(vfs, path)), true);
			}
			showMessage();
			await refreshTree();
			if (isDirectory) tree.querySelector(`details[data-path="${CSS.escape(path + "/")}"] > summary`)?.focus();
		} catch (error) {
			showMessage(error?.code === "EEXIST" || error?.code === "EISDIR"
				? `An entry named ${name} already exists.` : error?.message || "Unable to create the entry.", true);
			return;
		} finally {
			pendingWrites.delete(write);
			busyPaths.delete(path);
			updateSaveStatus();
		}
	}

	async function renameEntry(path) {
		if (!path || isBusy(path)) return;
		const isFolder = path.endsWith("/");
		const kind = isFolder ? "folder" : "file";
		const files = [...openFiles.values()].filter(file => pathWithin(file.path, path));
		if (files.some(file => file.saving)) {
			showMessage("Wait for the current save to finish before renaming.", true);
			return;
		}
		const current = vfs.baseName(path);
		const name = window.prompt("Rename " + kind, current);
		if (name === null || name === current) return;
		if (!name.trim() || name === "." || name === ".." || /[/\\\x00-\x1f\x7f]/.test(name)) {
			showMessage("Enter a valid " + kind + " name without a path.", true);
			return;
		}
		const entry = isFolder ? path.slice(0, -1) : path;
		const target = vfs.parentDir(entry) + name + (isFolder ? "/" : "");
		if ([...openFiles.keys()].some(key => pathWithin(key, target)) || isBusy(target)) {
			showMessage(`The name ${name} is already in use.`, true);
			return;
		}

		busyPaths.add(path);
		busyPaths.add(target);
		for (const file of files) file.close.disabled = true;
		updateSaveStatus();
		let write;
		try {
			write = vfs.fileSystem.mv(path, target, { overwrite: false });
			pendingWrites.add(write);
			await write;
			const movedPath = key => target + key.slice(path.length);
			for (const file of files) {
				file.path = movedPath(file.path);
				file.label.title = workspace.label(file.path);
				if (!isFolder) {
					file.name = file.title.textContent = name;
					file.close.setAttribute("aria-label", `Close ${name}`);
					if (!file.binary) file.language = setVfsAceMode(file.session, target);
				}
			}
			// Keep the map order aligned with the visible tab order.
			if (files.length) openFiles = new Map([...openFiles.values()].map(file => [file.path, file]));
			if (isFolder) {
				for (const folder of [...expanded].filter(folder => pathWithin(folder, path))) {
					expanded.delete(folder);
					expanded.add(movedPath(folder));
				}
			}
			if (pathWithin(selectedPath, path)) selectFile(movedPath(selectedPath));
			if (files.includes(active)) {
				updateFilebar(active);
				simulation?.changed();
			}
			const controlFor = entry => isFolder
				? tree.querySelector(`details[data-path="${CSS.escape(entry)}"] > summary`)
				: fileRows.get(entry)?.querySelector(".studio-filename");
			const restoreFocus = controlFor(path)?.contains(document.activeElement);
			showMessage(active?.error, Boolean(active?.error));
			await queueSessionSave(true);
			await refreshTree();
			if (restoreFocus && document.activeElement === document.body) controlFor(target)?.focus();
		} catch (error) {
			const collision = ["EEXIST", "EISDIR", "ENOTDIR"].includes(error?.code);
			showMessage(collision ? `An entry named ${name} already exists.` : error?.message || "Unable to rename the " + kind + ".", true);
		} finally {
			pendingWrites.delete(write);
			busyPaths.delete(path);
			busyPaths.delete(target);
			for (const file of files) file.close.disabled = false;
			updateSaveStatus();
		}
	}

	async function deleteFile(path) {
		const file = openFiles.get(path);
		if (file?.saving || isBusy(path)) return;
		const name = vfs.baseName(path);
		const question = file?.dirty ? `Delete ${name} and discard its unsaved changes?` : `Delete ${name} from the VFS?`;
		if (!window.confirm(question)) return;
		busyPaths.add(path);
		updateSaveStatus();
		let write;
		try {
			write = vfs.deleteTree(path, { expectedFile: file?.snapshot });
			pendingWrites.add(write);
			await write;
			if (file) removeTab(file);
			if (selectedPath === path) selectFile(undefined);
			await refreshTree();
		} catch (error) {
			showMessage(error?.message || "Unable to delete the file.", true);
		} finally {
			pendingWrites.delete(write);
			busyPaths.delete(path);
			updateSaveStatus();
		}
	}

	try {
		vfs = await window.vfsReady;
		vfs.addEventListener("change", refreshTree);
	} catch (error) {
		treeEmpty.textContent = "Local storage unavailable.";
		showMessage("Unable to open IndexedDB. " + (error.message || error), true);
		return;
	}

	document.getElementById("studio-new-file").addEventListener("click", () => createEntry("/", false));
	document.getElementById("studio-new-folder").addEventListener("click", () => createEntry("/", true));
	document.getElementById("studio-save-copy").addEventListener("click", () => saveCopy(active));
	toggle.addEventListener("click", () => {
		simulation?.showFiles();
		showExplorer(studio.dataset.explorerOpen !== "true");
	});
	tree.addEventListener("toggle", (event) => {
		const folder = event.target;
		if (folder.open) expanded.add(folder.dataset.path);
		else expanded.delete(folder.dataset.path);
		queueSessionSave();
	}, true);
	tree.addEventListener("click", (event) => {
		const summary = event.target.closest("summary");
		if (summary && event.target.closest(".studio-file-actions")) {
			event.preventDefault();
			menuForRow(summary);
			return;
		}
		const row = event.target.closest("[data-studio-file]");
		if (!row) return;
		const path = row.dataset.studioFile;
		if (isBusy(path)) { event.preventDefault(); return; }
		selectFile(path);
		if (event.target.closest(".studio-file-actions")) menuForRow(row);
		// The first click already opens the file. Keyboard activation has a click count of zero.
		else if (event.detail < 2) openFile(path);
	});
	explorer.addEventListener("contextmenu", (event) => {
		event.preventDefault();
		showMenu(event.target, event.clientX, event.clientY);
	});
	explorer.addEventListener("keydown", (event) => {
		if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
		event.preventDefault();
		const rect = event.target.getBoundingClientRect();
		showMenu(event.target, rect.left + 12, rect.top + Math.min(rect.height, 30));
	});
	menu.addEventListener("keydown", (event) => {
		if (event.key === "Escape" || event.key === "Tab") {
			event.preventDefault();
			hideMenu(true);
		} else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
			event.preventDefault();
			const items = menuItems.filter(item => !item.hidden);
			const index = items.indexOf(document.activeElement);
			const step = event.key === "ArrowUp" ? -1 : 1;
			items[(index + step + items.length) % items.length].focus();
		}
	});
	menu.addEventListener("click", async (event) => {
		const item = event.target.closest("[data-command]");
		if (!item || item.hidden || !context) return;
		const action = item.dataset.command;
		const { path, directory } = context;
		hideMenu(true);
		if (action === "new-file" || action === "new-folder") {
			await createEntry(directory, action === "new-folder");
		} else if (action === "delete") {
			await deleteFile(path);
		} else if (action === "rename") {
			await renameEntry(path);
		} else {
			try {
				await downloadVfsFile(vfs, path);
			} catch (error) {
				showMessage(error?.message || "Unable to download the file.", true);
			}
		}
	});
	document.addEventListener("pointerdown", (event) => {
		if (!menu.contains(event.target)) hideMenu();
	});
	window.addEventListener("resize", () => hideMenu());
	treeScroll.addEventListener("scroll", () => hideMenu());
	saveButton.addEventListener("click", () => saveFile(active));
	document.addEventListener("keydown", (event) => {
		if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
		if (event.key.toLowerCase() === "s") {
			event.preventDefault();
			event.stopPropagation();
			saveFile(active);
		}
	}, true);
	tablist.addEventListener("keydown", (event) => {
		if (!event.target.matches('[role="tab"]')) return;
		const files = [...openFiles.values()];
		const index = files.findIndex(file => file.label === event.target);
		const destination = {
			ArrowLeft: (index - 1 + files.length) % files.length,
			ArrowRight: (index + 1) % files.length,
			Home: 0,
			End: files.length - 1
		}[event.key];
		if (destination !== undefined) {
			event.preventDefault();
			activate(files[destination]);
			files[destination].label.focus();
		} else if (event.key === "Delete") {
			event.preventDefault();
			closeTab(files[index]);
		}
	});
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) persistSession();
		else {
			refreshTree();
			if (active && !restoring && !autosaveWarning) {
				refreshDraftNotice().catch(error => showMessage(error.message, true));
			}
		}
	});
	window.addEventListener("focus", refreshTree);
	window.addEventListener("pagehide", persistSession);
	window.addEventListener("pageshow", refreshTree);
	window.addEventListener("beforeunload", (event) => {
		persistSession();
		if (pendingWrites.size || (storedRevision < stateRevision && [...openFiles.values()].some(file => file.dirty))) {
			event.preventDefault();
			event.returnValue = true;
		}
	});
	studio.inert = true;
	try {
		await restoreSession();
	} catch (error) {
		if (error instanceof UnsupportedStudioSessionError) autosaveWarning = error.message;
		showMessage(error?.message || "Unable to restore the editor session.", true);
	} finally {
		restoring = false;
		await refreshTree();
		studio.inert = false;
	}
	simulation = DeckStudioSimulation({vfs,active:()=>active,editor:()=>editor,openFile,refreshTree,saveFile,showExplorer});
	if (workspace.contains(requested) && !requested.endsWith("/")) {
		const path = requested;
		for (let parent = fileRows.get(path)?.parentElement.closest("details"); parent; parent = parent.parentElement.closest("details")) {
			parent.open = true;
		}
		await openFile(path);
	} else if (requested) showMessage("Choose a file inside this editor’s workspace.", true);
}

mountStudio(new StudioWorkspace({})).catch(error => {
	const message = document.getElementById("studio-message");
	message.hidden = false;
	message.textContent = "Could not start the editor. " + (error.message || error);
});
