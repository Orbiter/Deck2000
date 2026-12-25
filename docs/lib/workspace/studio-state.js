"use strict";

class UnsupportedStudioSessionError extends Error {
	constructor() {
		super("Unsupported editor session format. Draft autosave is unavailable. Save files before leaving.");
	}
}

function normalizeStudioState(state, workspace = new StudioWorkspace({ studioRoot: "/" })) {
	if (state !== undefined && (state?.version !== 1 || !Array.isArray(state.tabs))) {
		throw new UnsupportedStudioSessionError();
	}
	const tabs = [];
	const paths = new Set();
	if (state) {
		for (const entry of state.tabs) {
			if (!workspace.contains(entry?.path) || entry.path.endsWith("/") || paths.has(entry.path)) continue;
			paths.add(entry.path);
			const tab = { path: entry.path };
			if (Number.isInteger(entry.cursor?.row) && entry.cursor.row >= 0 &&
				Number.isInteger(entry.cursor?.column) && entry.cursor.column >= 0) {
				tab.cursor = { row: entry.cursor.row, column: entry.cursor.column };
			}
			for (const key of ["scrollTop", "scrollLeft"]) {
				if (Number.isFinite(entry[key]) && entry[key] >= 0) tab[key] = entry[key];
			}
			if (typeof entry.draft === "string" && typeof entry.base === "string") {
				tab.draft = entry.draft;
				tab.base = entry.base;
				tab.binary = Boolean(entry.binary);
				if (Array.isArray(entry.alternates)) {
					tab.alternates = entry.alternates
						.filter(item => typeof item?.draft === "string" && typeof item.base === "string")
						.map(({ draft, base, binary }) => ({ draft, base, binary }));
				}
			}
			tabs.push(tab);
		}
	}
	return {
		version: 1,
		tabs,
		activePath: paths.has(state?.activePath) ? state.activePath : tabs[0]?.path,
		expandedFolders: Array.isArray(state?.expandedFolders)
			? [...new Set(state.expandedFolders.filter(path => workspace.contains(path) && path.endsWith("/")))]
			: [],
		explorerOpen: state?.explorerOpen !== false
	};
}

// Non-path records are private to the UI and never enter a directory or archive.
async function readStudioState(vfs, workspace) {
	let value;
	try {
		value = await vfs.get("studio.session");
	} catch (error) {
		if (error !== "Key not found") throw error;
	}
	return normalizeStudioState(value, workspace);
}

function sameStudioDraft(a, b) {
	return a?.draft === b?.draft && a?.base === b?.base && Boolean(a?.binary) === Boolean(b?.binary);
}

function studioDrafts(tab) {
	if (tab?.draft === undefined) return [];
	return [{ base: tab.base, draft: tab.draft, binary: tab.binary }, ...(tab.alternates || [])];
}

function withStudioDrafts(tab, drafts) {
	const { base, draft, binary, alternates, ...view } = tab;
	if (drafts.length) Object.assign(view, drafts[0]);
	if (drafts.length > 1) view.alternates = drafts.slice(1);
	return view;
}

async function updateStudioState(vfs, workspace, transform) {
	return vfs.update("studio.session", state => transform(normalizeStudioState(state, workspace)));
}

function writeStudioState(vfs, state, workspace, previous) {
	// Only replace a draft this editor actually changed. A view-only save must neither
	// erase another editor's draft nor bring back a version it saved or discarded.
	const before = new Map(previous?.tabs.map(tab => [tab.path, tab]));
	return updateStudioState(vfs, workspace, latest => {
		const stored = new Map(latest.tabs.map(tab => [tab.path, tab]));
		const local = new Map(state.tabs.map(tab => [tab.path, tab]));
		const tabs = [];
		for (const path of new Set([...local.keys(), ...stored.keys()])) {
			const tab = local.get(path);
			const old = before.get(path);
			const drafts = studioDrafts(stored.get(path));
			if (!sameStudioDraft(tab, old)) {
				const index = drafts.findIndex(item => sameStudioDraft(item, old));
				if (index !== -1) drafts.splice(index, 1);
				if (tab?.draft !== undefined && !drafts.some(item => sameStudioDraft(item, tab))) {
					// Concurrent edits to the same file stay recoverable after both windows close.
					drafts.splice(index === -1 ? drafts.length : index, 0, { base: tab.base, draft: tab.draft, binary: tab.binary });
				}
			}
			if (tab || drafts.length) tabs.push(withStudioDrafts(tab || stored.get(path), drafts));
		}
		return { ...state, tabs };
	});
}

function discardStudioDraft(vfs, workspace, path, draft) {
	return updateStudioState(vfs, workspace, state => {
		const index = state.tabs.findIndex(tab => tab.path === path);
		const tab = state.tabs[index];
		const drafts = studioDrafts(tab);
		const match = drafts.findIndex(item => sameStudioDraft(item, draft));
		if (match === -1) {
			throw new Error("This draft changed in another tab. Reopen the draft list to review it.");
		}
		drafts.splice(match, 1);
		state.tabs[index] = withStudioDrafts(tab, drafts);
		return state;
	});
}
