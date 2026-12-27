"use strict";

function createVfsAceEditor(host, signal) {
	const theme = () => ({
		cssClass: "ace-deck", cssText: "", padding: 12,
		isDark: document.documentElement.dataset.theme === "dark"
	});
	const editor = window.ace.edit(host, {
		theme: theme(),
		fontFamily: getComputedStyle(host).getPropertyValue("--mono").trim(),
		fontSize: 14,
		showPrintMargin: false
	});
	// Each page creates one editor and reuses it across files and dialogs.
	document.addEventListener("deck2000-theme", () => editor.setTheme(theme()), {signal});
	return editor;
}

// Keep command guards and keyboard behavior identical to the buttons.
// The general file editor already handles its own Save shortcut.
function bindVfsProgramKeys(editor, run, save) {
	for (const [name,key,button] of [["programAction","Enter",run],["saveProgram","S",save]]) {
		if (button) editor.commands.addCommand({
			name, bindKey: {win:"Ctrl-"+key, mac:"Command-"+key}, exec:()=>button.click()
		});
	}
}

// Keep the syntax modes available when the editor is opened directly from disk.
const vfsAceModes = new Set([
	"c_cpp", "css", "golang", "html", "java", "javascript", "json", "jsx",
	"markdown", "python", "rust", "sh", "tsx", "typescript", "xml", "yaml"
]);

async function loadVfsAce() {
	const base = "lib/workspace/vendor/ace-1.45.2/";
	await DeckResources.script(base + "ace.js");
	await DeckResources.script(base + "ext-modelist.js");
}

function setVfsAceMode(session, path) {
	if (/\.(ino|pde)$/i.test(path)) {
		session.setMode("ace/mode/c_cpp");
		return "Arduino C++";
	}
	const detected = window.ace.require("ace/ext/modelist").getModeForPath(path);
	const supported = vfsAceModes.has(detected.name);
	session.setMode(supported ? detected.mode : "ace/mode/text");
	return supported ? detected.caption : "Plain text";
}

function createVfsAceSession(path, source, binary = false) {
	const session = window.ace.createEditSession(source);
	session.setUseWorker(false);
	const language = binary ? "Binary · hex" : setVfsAceMode(session, path);
	session.setUseWrapMode(true);
	return { session, language };
}

// Always compare with the exact bytes that were opened, even when Ace
// normalizes line endings or a second window edits the same file.
async function readVfsSource(vfs, path) {
	const snapshot = await vfs.fileSystem.readFile(path);
	const value = vfs.fileSystem.fileValue(snapshot.bytes);
	if (typeof value === "string") return { text: value, snapshot, binary: false };
	const rows = [];
	for (let i = 0; i < value.length; i += 16) {
		rows.push(Array.from(value.subarray(i, i + 16), byte => byte.toString(16).padStart(2, "0")).join(" "));
	}
	return { text: rows.join("\n"), snapshot, binary: true };
}

function vfsSourceBytes(text, binary) {
	if (!binary) return new TextEncoder().encode(text);
	const hex = text.replace(/\s+/g, "");
	if (hex.length % 2 || /[^0-9a-f]/i.test(hex)) throw new Error("Enter two hexadecimal digits per byte.");
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return bytes;
}

async function writeVfsSource(vfs, file, text) {
	if (!file.snapshot) throw new Error("The original changed. Save a copy to keep your draft.");
	const bytes = vfsSourceBytes(text, file.binary);
	file.snapshot = await DeckFiles.commit(vfs, file.path, bytes, file.snapshot);
	return text;
}

function createVfsEditor({ onStatus, onSaved }) {
	const dialog = document.getElementById("vfs-editor");
	const host = document.getElementById("vfs-editor-input");
	const pathLabel = document.getElementById("vfs-editor-path");
	const modeLabel = document.getElementById("vfs-editor-mode");
	const status = document.getElementById("vfs-editor-status");
	const discardButton = document.getElementById("vfs-editor-discard");
	const saveButton = document.getElementById("vfs-editor-save");

	let editor;
	let file;
	let openRequest = 0;
	let saving = false;

	function close(discard = false) {
		if (saving || !dialog.open) return;
		if (!discard && file && editor.getValue() !== file.initial && !window.confirm("Discard your unsaved changes?")) return;
		if (editor.searchBox?.active) editor.searchBox.hide();
		dialog.close();
		file = null;
	}

	async function save() {
		if (!file || saving) return;
		const { path, initial } = file;
		const value = editor.getValue();
		if (value === initial) {
			close();
			return;
		}

		saving = true;
		editor.setReadOnly(true);
		saveButton.disabled = true;
		discardButton.disabled = true;
		status.textContent = "Saving…";
		try {
			const vfs = await window.vfsReady;
			await writeVfsSource(vfs, file, value);
		} catch (error) {
			status.textContent = error?.message || "Unable to save the file.";
			return;
		} finally {
			saving = false;
			editor.setReadOnly(false);
			saveButton.disabled = false;
			discardButton.disabled = false;
		}
		close(true);
		onSaved(path);
	}

	discardButton.addEventListener("click", () => close(true));
	saveButton.addEventListener("click", save);
	dialog.addEventListener("cancel", (event) => {
		event.preventDefault();
		close();
	});
	dialog.addEventListener("click", (event) => {
		if (event.target !== dialog) return;
		const { left, right, top, bottom } = dialog.getBoundingClientRect();
		const { clientX, clientY } = event;
		if (clientX < left || clientX > right || clientY < top || clientY > bottom) close();
	});

	return async function open(path) {
		if (!path || path.endsWith("/") || dialog.open) return;
		const request = ++openRequest;
		try {
			const vfs = await window.vfsReady;
			const source = await readVfsSource(vfs, path);
			if (request !== openRequest) return;

			if (!editor) {
				await loadVfsAce();
				if (request !== openRequest) return;
				editor = createVfsAceEditor(host);
				editor.commands.addCommand({
					name: "saveVfsFile",
					bindKey: { win: "Ctrl-S", mac: "Command-S" },
					exec: save
				});
				new ResizeObserver(() => {
					if (dialog.open) editor.resize();
				}).observe(host);
			}

			const { session, language } = createVfsAceSession(path, source.text, source.binary);
			const previous = editor.session;
			editor.setSession(session);
			previous.destroy();

			file = { path, snapshot: source.snapshot, binary: source.binary, initial: session.getValue() };
			pathLabel.textContent = path;
			modeLabel.textContent = language;
			status.textContent = "";
			onStatus("");
			dialog.showModal();
			editor.resize(true);
			editor.focus();
		} catch {
			if (request === openRequest) onStatus("Unable to load file for editing.", true);
		}
	};
}
