/**
 * Virtual File System (VFS) using IndexedDB with Bash-like Commands
 * (C) 2026 by Michael Peter Christen
 *
 * This library is free software; you can redistribute it and/or
 * modify it under the terms of the GNU Lesser General Public
 * License as published by the Free Software Foundation; either
 * version 2.1 of the License, or (at your option) any later version.
 *
 * This library is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public License
 * along with this program in the file lgpl21.txt
 * If not, see <http://www.gnu.org/licenses/>.
 *
 * Modified 2026-12-25 for Deck2000. Isolated local storage, file changes
 * across tabs and folder archives without SUSI services or bundled projects.
 * Modified 2026-12-26 to return the committed file identity to local editors.
 */

/**
 * This script implements a simple key-value store using IndexedDB, which is a low-level API
 * for client-side storage of significant amounts of structured data, including files/blobs.
 *
 * The VFS provides a set of methods for storing, retrieving, and deleting key-value pairs in an
 * IndexedDB object store, where keys represent paths in a file system-like structure.
 * Paths are delimited by a slash (/) and must start with a leading slash.
 * Paths ending with a slash are considered directories, while paths not ending with a slash are considered files.
 *
 * The VFS includes Bash-like commands for manipulating the virtual file system.
 *
 * Pages and classic workers can open independent instances with VirtualFileSystem.open().
 * The workspace pages also share a default instance through vfsReady.
 */

(() => {
  'use strict';

  const vfsDatabaseName = 'deck2000.vfs';
  const vfsSessions = new WeakMap();
  const vfsScriptURL = globalThis.document?.currentScript?.src || globalThis.location?.href;
  const vfsTextDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

  function newVfsGeneration() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function validateVfsPreload(entries, { includeImplicitDirectories = true } = {}) {
    const records = new Map();
    const explicitPaths = new Set();
    for (const { path, value } of entries) {
      if (typeof path !== 'string' || !path.startsWith('/') || /[\\\x00-\x1f\x7f]/.test(path)) {
        throw new Error('Invalid VFS preload path.');
      }
      const directory = path.endsWith('/');
      const parts = path.slice(1, directory ? -1 : undefined).split('/');
      if (parts.some(part => !part || part === '.' || part === '..') || explicitPaths.has(path)) {
        throw new Error(`Invalid or duplicate VFS preload path: ${path}`);
      }
      explicitPaths.add(path);
      const counterpart = directory ? path.slice(0, -1) : path + '/';
      if (records.has(counterpart)) throw new Error(`File and folder conflict in VFS preload: ${path}`);
      if (!directory && typeof value !== 'string' && !(value instanceof Blob) &&
        !(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value)) {
        throw new Error(`Missing or invalid VFS preload contents: ${path}`);
      }
      let parent = '';
      for (const part of parts.slice(0, -1)) {
        parent += '/' + part;
        if (records.has(parent)) throw new Error(`File used as a folder in VFS preload: ${parent}`);
        records.set(parent + '/', '');
      }
      const content = directory ? '' : value;
      records.set(path, content instanceof ArrayBuffer ? content.slice(0)
        : ArrayBuffer.isView(content) ? new Uint8Array(content.buffer, content.byteOffset, content.byteLength).slice()
        : content);
    }
    const paths = includeImplicitDirectories ? records.keys() : explicitPaths;
    return Array.from(paths, path => ({ path, value: records.get(path) }));
  }

  function vfsFileValue(data) {
    try {
      const text = vfsTextDecoder.decode(data);
      if (!text.includes('\0')) return text;
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
    return data;
  }


  async function initializeVfsDatabase(database, loadDefaults) {
    const initial = await vfsTransaction(database, 'readonly', (_, meta) => vfsRequest(meta.get('state')));
    if (initial) return rememberVfsSession(database, initial);

    // Multiple pages can race to initialize the same database. Only one seeds it.
    const entries = validateVfsPreload(await loadDefaults());
    const state = await vfsTransaction(database, 'readwrite', async (store, meta) => {
      const current = await vfsRequest(meta.get('state'));
      if (current) return current;
      for (const { path, value } of entries) {
        await vfsRequest(store.add({ id: path, value, fileId: newVfsGeneration(), mtime: Date.now() }));
      }
      const value = { initialized: true, generation: newVfsGeneration() };
      await vfsRequest(meta.put(value, 'state'));
      return value;
    });
    rememberVfsSession(database, state);
  }

  function rememberVfsSession(database, state) {
    const generation = state?.generation;
    vfsSessions.set(database, { generation, stale: false });
  }

  function checkVfsGeneration(session, state) {
    if (session && (session.stale || state?.generation !== session.generation)) {
      session.stale = true;
      throw Object.assign(new Error('The VFS was reset. Reopen it before making changes.'), { code: 'ESTALE' });
    }
  }


  async function vfsTransaction(database, mode, operation, guard, signal = guard?.signal) {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const transaction = database.transaction(['keyValueStore', 'metadata'], mode);
      let result;
      let failure;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure || transaction.error);
      const metadata = transaction.objectStore('metadata');
      (async () => {
        const session = vfsSessions.get(database);
        if (mode === 'readwrite' && session) {
          const state = await vfsRequest(metadata.get('state'));
          checkVfsGeneration(session, state);
        }
        const store = transaction.objectStore('keyValueStore');
        const value = await operation(store, metadata);
        if (mode === 'readwrite') {
          const state = await vfsRequest(metadata.get('state'));
          if (state || session) await vfsRequest(metadata.put({ ...state, revision: (state?.revision ?? 0) + 1 }, 'state'));
        }
        // A cancellation can arrive while an IDB request is pending. Abort before the transaction commits,
        // even when its file writes already succeeded within the still-uncommitted transaction.
        signal?.throwIfAborted();
        return value;
      })().then((value) => {
        result = value;
      }).catch((error) => {
        failure = error;
        try {
          transaction.abort();
        } catch {
          reject(error);
        }
      });
    });
  }

  function vfsRequest(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function vfsDirectoryRange(path, descendantsOnly = false) {
    return IDBKeyRange.bound(path, `${path.slice(0, -1)}0`, descendantsOnly, true);
  }


  async function loadVfsScript(url) {
    if (typeof document === 'undefined') return importScripts(url.href);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = () => reject(new Error('Cannot load the local ZIP library.'));
      script.src = url.href;
      document.head.append(script);
    });
  }

  const maxEntries = 20000;
  // Every VFS connection in this page or worker uses the same lazily loaded ZIP codec.
  let vfsZipLibraryRequest;

  async function loadVfsZipLibrary() {
    if (globalThis.zip?.ZipReader && globalThis.zip?.ZipWriter) return globalThis.zip;
    if (!vfsZipLibraryRequest) {
      const url = new URL('vendor/zip-2.25.0.min.js', vfsScriptURL);
      vfsZipLibraryRequest = loadVfsScript(url).then(() => {
        if (!globalThis.zip?.ZipReader || !globalThis.zip?.ZipWriter) throw new Error('The VFS ZIP library is unavailable.');
        return globalThis.zip;
      }).catch(error => {
        vfsZipLibraryRequest = undefined;
        throw error;
      });
    }
    return vfsZipLibraryRequest;
  }

  function createVfsArchive(vfs) {
    const maxArchiveBytes = 64 * 1024 * 1024;
    const maxExpandedBytes = 128 * 1024 * 1024;

    // Count actual extracted bytes as well as the sizes declared by the archive.
    function createZipEntryReader(maxTotalBytes, limitMessage) {
      let extracted = 0;
      return async (entry, entryLimit) => {
        let length = 0;
        const chunks = [];
        await entry.getData(new WritableStream({ write(chunk) {
          length += chunk.byteLength;
          extracted += chunk.byteLength;
          if (length > entryLimit || extracted > maxTotalBytes) throw new Error(limitMessage);
          chunks.push(chunk);
        } }), { checkSignature: true, checkCrc32: true, useWebWorkers: false });
        const bytes = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return bytes;
      };
    }

    function entryParts(filename, directory) {
      const path = filename.replaceAll("\\", "/");
      const parts = path.replace(/\/$/, "").split("/").filter((part) => part !== ".");
      if (filename.length > 2048 || parts.length > 100 || (!directory && !parts.length) || /^[a-z]:/i.test(parts[0] || "") ||
        parts.some((part) => !part || part === ".." || /[\x00-\x1f\x7f]/.test(part))) {
        throw new Error(`Invalid ZIP path: ${filename}`);
      }
      return parts;
    }

    async function readFolder(file, ...entryFiles) {
      if (!entryFiles.length) entryFiles.push("index.html");
      if (file.size > maxArchiveBytes) throw new Error("ZIP imports are limited to 64 MiB compressed.");
      const stem = file.name.replace(/\.zip$/i, "").trim();
      const name = !stem || stem === "." || stem === ".." || /[/\\\x00-\x1f\x7f]/.test(stem) || /^[a-z]:/i.test(stem)
        ? "Archive"
        : stem;
      const zip = await loadVfsZipLibrary();
      const reader = new zip.ZipReader(new zip.BlobReader(file), { useWebWorkers: false, checkCrc32: true });
      const entries = [];
      try {
        const list = await reader.getEntries();
        if (list.length > maxEntries) throw new Error("ZIP imports are limited to 20,000 entries.");
        let expandedBytes = 0;
        for (const entry of list) {
          expandedBytes += entry.uncompressedSize;
          if (entry.encrypted) throw new Error("Password-protected ZIP imports are not supported.");
          if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0 || expandedBytes > maxExpandedBytes) {
            throw new Error("ZIP imports are limited to 128 MiB unpacked.");
          }
        }
        const archive = list.map((entry) => ({
          entry,
          parts: entryParts(entry.filename, entry.directory)
        })).filter(({ parts }) => parts.length);
        // Older app exports and ordinary folder exports may wrap their contents in one folder.
        const root = archive[0]?.parts[0];
        const singleRoot = archive.every(({ entry, parts }) => parts[0] === root && (parts.length > 1 || entry.directory));
        const wrapped = singleRoot && archive.some(({ entry, parts }) =>
          !entry.directory && parts.length === 2 && entryFiles.includes(parts[1]));
        const stripRoot = singleRoot && (root === name || wrapped);
        const paths = new Map();
        for (const { entry, parts } of archive) {
          const relative = stripRoot ? parts.slice(1) : parts;
          let path = "";
          for (const [index, part] of relative.entries()) {
            path += index === 0 ? part : `/${part}`;
            const isDirectory = index < relative.length - 1 || entry.directory;
            if (paths.has(path) && (!isDirectory || paths.get(path))) {
              throw new Error(`Conflicting ZIP entries: ${path}`);
            }
            paths.set(path, isDirectory ? null : entry);
            if (paths.size > maxEntries) throw new Error("Too many files and folders in this ZIP.");
          }
        }

        const readEntry = createZipEntryReader(maxExpandedBytes, "ZIP extraction limit reached.");
        for (const [path, entry] of paths) {
          if (entry) {
            const bytes = await readEntry(entry, entry.uncompressedSize);
            if (bytes.byteLength !== entry.uncompressedSize) throw new Error("Invalid ZIP entry size.");
            entries.push({ path, value: vfsFileValue(bytes) });
          } else {
            entries.push({ path: `${path}/`, value: "" });
          }
        }
      } finally {
        await reader.close();
      }
      return { name, entries };
    }

    async function importFolder(file) {
      const { name, entries } = await readFolder(file);
      return vfs.addFolderTree(name, entries);
    }

    async function exportFolder(path) {
      const folder = vfs.normalizeDirPath(path);
      const name = vfs.baseName(folder) || "VFS";
      const entries = await vfs.readFolderTree(folder);
      return writeFolder(name, entries, name + "/");
    }

    async function writeFolder(name, entries, prefix = "") {
      const zip = await loadVfsZipLibrary();
      const writer = new zip.ZipWriter(new zip.BlobWriter("application/zip"), { useWebWorkers: false });
      if (prefix) await writer.add(prefix, undefined, { directory: true });
      for (const entry of entries) {
        const filename = prefix + entry.path;
        if (entry.path.endsWith("/")) {
          await writer.add(filename, undefined, { directory: true });
        } else {
          await writer.add(filename, new zip.BlobReader(new Blob([entry.value])));
        }
      }
      return { name: `${name}.zip`, blob: await writer.close() };
    }

    return { readFolder, importFolder, exportFolder, writeFolder };
  }

  function createVfsFileSystem(database, directoryRange, notify) {
    const encoder = new TextEncoder();
    const read = (operation, { checkGeneration = false, guard } = {}) =>
      vfsTransaction(database, 'readonly', async (store, meta) => {
        if (checkGeneration) checkVfsGeneration(vfsSessions.get(database), await vfsRequest(meta.get('state')));
        return operation(store);
      }, guard);

    async function write(operation, guard) {
      const result = await vfsTransaction(database, 'readwrite', store => operation(store), guard);
      notify();
      return result;
    }

    function fail(code, path) {
      throw Object.assign(new Error(`${code}: ${path}`), { code });
    }

    function resolvePath(base, path) {
      if (typeof path !== 'string' || /[\\\x00-\x1f\x7f]/.test(path)) fail('EINVAL', path);
      const parts = path.startsWith('/') ? [] : base.split('/').filter(Boolean);
      for (const part of path.split('/')) {
        if (part === '..') parts.pop();
        else if (part && part !== '.') parts.push(part);
      }
      return '/' + parts.join('/');
    }

    function directoryKey(path) {
      return path === '/' ? '/' : path + '/';
    }

    function parent(path) {
      return path.slice(0, path.lastIndexOf('/')) || '/';
    }

    function bytes(value) {
      if (value instanceof ArrayBuffer) return new Uint8Array(value);
      if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      return encoder.encode(value ?? '');
    }

    function treeEntry(record) {
      const directory = record.id.endsWith('/');
      return { mtime: record.mtime ?? 0, mode: record.mode ?? (directory ? 0o755 : 0o644),
        size: directory ? 0 : record.value instanceof Blob ? record.value.size : bytes(record.value).byteLength };
    }

    function append(previous, value) {
      if (typeof previous === 'string' && typeof value === 'string') return previous + value;
      if (previous instanceof Blob || value instanceof Blob) return new Blob([previous, value]);
      const initial = bytes(previous);
      const added = bytes(value);
      const joined = new Uint8Array(initial.length + added.length);
      joined.set(initial);
      joined.set(added, initial.length);
      return vfsFileValue(joined);
    }

    async function lookup(store, path) {
      if (path !== '/') {
        const file = await vfsRequest(store.get(path));
        if (file) return file;
      }
      const key = directoryKey(path);
      const directory = await vfsRequest(store.get(key));
      if (directory) return directory;

      // Older VFS entries may have descendants without an explicit directory record.
      const firstChild = await vfsRequest(store.getKey(directoryRange(key)));
      return path === '/' || firstChild !== undefined ? { id: key, value: '' } : undefined;
    }

    async function requireEntry(store, path) {
      const record = await lookup(store, path);
      if (!record) fail('ENOENT', path);
      return record;
    }

    async function requireDirectory(store, path) {
      const record = await requireEntry(store, path);
      if (!record.id.endsWith('/')) fail('ENOTDIR', path);
      return record;
    }

    async function requireFile(store, path) {
      const record = await requireEntry(store, path);
      if (record.id.endsWith('/')) fail('EISDIR', path);
      return record;
    }

    async function verifyDestination(store, path, isDirectory) {
      const entry = await lookup(store, path);
      if (entry && entry.id.endsWith('/') !== isDirectory) {
        fail(isDirectory ? 'ENOTDIR' : 'EISDIR', path);
      }
      return entry;
    }

    // Legacy writes can create a file inside an implicit directory. Check every ancestor so a
    // file can never become a parent, without materializing extra directory records in old trees.
    async function checkParent(store, path, implicitParents) {
      if (!implicitParents) return requireDirectory(store, parent(path));
      for (let dir = parent(path); dir !== '/'; dir = parent(dir)) {
        if (await vfsRequest(store.getKey(dir)) !== undefined) fail('ENOTDIR', dir);
      }
    }

    async function transfer(src, dest, { move = false, recursive = false, overwrite = true, guard,
      implicitParents = false, mergeDirectories = false, fileOnly = false } = {}) {
      const source = resolvePath('/', src);
      const target = resolvePath('/', dest);
      const copyEntries = async (store) => {
        const original = await requireEntry(store, source);
        const isDirectory = original.id.endsWith('/');
        if (fileOnly && isDirectory) fail('EISDIR', source);
        if (!isDirectory && src.endsWith('/')) fail('ENOTDIR', source);
        if (!isDirectory && dest.endsWith('/')) fail('ENOTDIR', target);
        if (source === target && (move || (fileOnly && overwrite))) return;
        if (source === target || (isDirectory && target.startsWith(directoryKey(source)))) fail('EINVAL', target);
        if (isDirectory && !recursive) fail('EISDIR', source);
        if (target === '/') fail('EBUSY', target);
        if (mergeDirectories) await makeDirectories(store, parent(target), { recursive: true });
        else await checkParent(store, target, implicitParents);
        const existing = await verifyDestination(store, target, isDirectory);
        if (existing && !overwrite) fail('EEXIST', target);
        if (move && existing && isDirectory && !mergeDirectories &&
            await vfsRequest(store.getKey(directoryRange(existing.id, true))) !== undefined) fail('ENOTEMPTY', target);

        const targetKey = isDirectory ? directoryKey(target) : target;
        const children = isDirectory ? await vfsRequest(store.getAll(directoryRange(original.id, true))) : [];
        // Snapshot before moving. A legacy tree merge can move children up into their own ancestor.
        if (move) await vfsRequest(store.delete(isDirectory ? directoryRange(original.id) : original.id));
        const entries = [original, ...children];
        for (const record of entries) {
          const id = targetKey + record.id.slice(original.id.length);
          const directory = id.endsWith('/');
          const path = directory ? id.slice(0, -1) : id;
          if (existing && record !== original) await checkParent(store, path, true);
          const previous = record === original ? existing : existing && await verifyDestination(store, path, directory);
          const mtime = previous ? Math.max(Date.now(), (previous.mtime ?? 0) + 1, record.mtime ?? 0) : record.mtime;
          const copy = { ...record, id, mtime };
          if (!directory && (!move || !copy.fileId)) copy.fileId = newVfsGeneration();
          await vfsRequest(store.put(copy));
        }
      };
      return write(copyEntries, guard);
    }

    // Updates and deletes must reject exactly the same stale revision.
    // Blob contents are asynchronous, so compare their stored identity,
    // time and length without yielding outside the IndexedDB transaction.
    function checkFile(record, expected) {
      if (!expected) return;
      if (record && !record.id.endsWith('/') && (!expected.fileId || record.fileId === expected.fileId) &&
          (record.mtime ?? 0) === expected.mtime) {
        if (record.value instanceof Blob) {
          if (record.value.size === expected.bytes.length) return;
        } else {
          const current = bytes(record.value);
          if (current.length === expected.bytes.length && current.every((b, i) => b === expected.bytes[i])) return;
        }
      }
      throw Object.assign(new Error('The file changed or was removed. Reopen it or save your edits under another name.'), { code: 'ESTALE' });
    }

    async function changeEntry(store, key, updater, { exclusive = false, expectedFile, expectedFiles = [], expectedValue, directory = false,
      mode = directory ? 0o755 : 0o644, implicitParents = false, skipUnchanged = false, returnMtime = false, returnRevision = false } = {}) {
      await checkParent(store, key, implicitParents);
      // Check related revisions in the same transaction as the write. A
      // read in a separate transaction leaves a window for reassignment.
      for (const {path,file} of expectedFiles) checkFile(await lookup(store,resolvePath('/',path)),file);
      const existing = await lookup(store, key);
      if (existing && exclusive) fail('EEXIST', key);
      if (existing && existing.id.endsWith('/') !== directory) fail(directory ? 'ENOTDIR' : 'EISDIR', key);
      if (expectedValue !== undefined && existing?.value !== expectedValue) {
        throw new Error('The file changed or was removed while you were editing.');
      }
      checkFile(existing, expectedFile);
      const value = updater(existing?.value);
      if (value && typeof value.then === 'function') throw new Error('VFS updates must be synchronous.');
      if (skipUnchanged && existing && value === existing.value) {
        if (returnRevision) return { mtime: existing.mtime ?? 0, fileId: existing.fileId };
        return returnMtime ? existing.mtime ?? 0 : value;
      }
      const mtime = Math.max(Date.now(), (existing?.mtime ?? 0) + 1);
      const updated = { ...(existing ?? { fileId: newVfsGeneration() }), id: directory ? directoryKey(key) : key, value, mode: existing?.mode ?? mode, mtime };
      await vfsRequest(store.put(updated));
      if (returnRevision) return { mtime, fileId: updated.fileId };
      return returnMtime ? mtime : value;
    }

    async function makeDirectories(store, key, { recursive, mode = 0o755 }) {
      if (key === '/') {
        if (!recursive) fail('EEXIST', key);
        return;
      }
      const parts = key.slice(1).split('/');
      const directories = recursive
        ? parts.map((_, index) => '/' + parts.slice(0, index + 1).join('/'))
        : [key];
      if (!recursive) await requireDirectory(store, parent(key));
      for (const directory of directories) {
        const existing = await lookup(store, directory);
        if (existing) {
          if (!recursive) fail('EEXIST', directory);
          if (!existing.id.endsWith('/')) fail('ENOTDIR', directory);
          if (await vfsRequest(store.getKey(existing.id)) !== undefined) continue;
        }
        await vfsRequest(store.add({ id: directoryKey(directory), value: '', mode, mtime: Date.now() }));
      }
    }

    async function readFile(path) {
      const { value, fileId, mtime = 0 } = await read((store) => requireFile(store, resolvePath('/', path)));
      return { bytes: value instanceof Blob ? new Uint8Array(await value.arrayBuffer()) : bytes(value), mtime, fileId };
    }

    function attributes(record) {
      const { mtime, ...entry } = treeEntry(record);
      return { ...entry, isDirectory: record.id.endsWith('/'), mtime: new Date(mtime),
        ...(record.atime !== undefined && { atime: new Date(record.atime) }) };
    }

    function resized(value, size, offset = 0, data = new Uint8Array()) {
      if (!Number.isSafeInteger(size) || size < 0) fail('EINVAL', size);
      if (value instanceof Blob) {
        const prefix = value.slice(0, offset);
        const end = offset + data.byteLength;
        return new Blob([prefix, new Uint8Array(offset - prefix.size), data, value.slice(end, size),
          new Uint8Array(Math.max(0, size - Math.max(value.size, end)))]);
      }
      const result = new Uint8Array(size);
      result.set(bytes(value).subarray(0, size));
      result.set(data, offset);
      return vfsFileValue(result);
    }

    async function metadata(store, record, { size, mode, mtime, atime }) {
      const updated = { ...record };
      if (size !== undefined) {
        if (record.id.endsWith('/')) fail('EISDIR', record.id);
        updated.value = resized(record.value, size);
        updated.mtime = Math.max(Date.now(), (record.mtime ?? 0) + 1);
      }
      if (mode != null) updated.mode = mode;
      if (mtime != null) updated.mtime = mtime;
      if (atime != null) updated.atime = atime;
      await vfsRequest(store.put(updated));
    }

    return {
      resolvePath,
      readFile,
      fileValue: vfsFileValue,

      entries(path, { includeSelf = false } = {}) {
        const prefix = directoryKey(resolvePath('/', path));
        return read(async store => (await vfsRequest(store.getAllKeys(directoryRange(prefix, !includeSelf)))).map(key => key.slice(prefix.length)));
      },

      stat(path, options) {
        return read(async (store) => {
          const record = await requireEntry(store, resolvePath('/', path));
          return attributes(record);
        }, options);
      },

      // Bind byte operations to the record opened. A moved, unlinked or replaced path is stale,
      // including mutations by other tabs. New files get their identity at creation.
      async openFile(path, { create = false, truncate = false, mode = 0o644, guard } = {}) {
        const key = resolvePath('/', path);
        const readOptions = { checkGeneration: true, guard };
        const fileId = create || truncate ? await write(async (store) => {
          if (create) await changeEntry(store, key, () => '', { exclusive: true, mode });
          const record = await requireFile(store, key);
          if (truncate) {
            const updated = { ...record, value: '', mtime: Math.max(Date.now(), (record.mtime ?? 0) + 1) };
            await vfsRequest(store.put(updated));
          }
          return record.fileId;
        }, guard) : await read(async store => (await requireFile(store, key)).fileId, readOptions);
        const access = (mode, operation) => {
          const checked = async (store) => {
            const record = await vfsRequest(store.get(key));
            if (!record || record.fileId !== fileId) fail('ESTALE', key);
            return operation(record, store);
          };
          return mode === 'readonly' ? read(checked, readOptions) : write(checked, guard);
        };
        return {
          stat: () => access('readonly', attributes),
          async read(offset, length) {
            const value = await access('readonly', record => record.value);
            return value instanceof Blob ? new Uint8Array(await value.slice(offset, offset + length).arrayBuffer())
              : bytes(value).slice(offset, offset + length);
          },
          write(offset, data, append) {
            return access('readwrite', async (record, store) => {
              const { size } = treeEntry(record);
              if (append) offset = size;
              if (!data.byteLength) return 0;
              const value = resized(record.value, Math.max(size, offset + data.byteLength), offset, data);
              const updated = { ...record, value, mtime: Math.max(Date.now(), (record.mtime ?? 0) + 1) };
              await vfsRequest(store.put(updated));
              return data.byteLength;
            });
          },
          setMetadata: attr => access('readwrite', (record, store) => metadata(store, record, attr))
        };
      },

      async readBytes(path) {
        return (await readFile(path)).bytes;
      },

      async write(path, data, options = {}) {
        const value = options.preserveValue || typeof data === 'string' ? data : vfsFileValue(data);
        const key = resolvePath('/', path);
        const result = await write(async store => {
          const revision = await changeEntry(store, key, previous =>
            options.append && previous !== undefined ? append(previous, value) : value, options);
          // A manifest and the new file it names must commit together.
          // Exclusive creation also protects files added by another tab.
          const extra = options.createFile;
          if (extra) {
            const path = resolvePath('/', extra.path);
            try { await changeEntry(store, path, () => extra.value, { exclusive: true }); }
            catch (error) {
              if (error.code === 'EEXIST') error.conflictPath = path;
              throw error;
            }
          }
          return revision;
        }, options.guard);
        if (options.returnMtime || options.returnRevision) return result;
      },

      update(path, updater, options = {}) {
        const key = resolvePath('/', path);
        return write((store) => changeEntry(store, key, updater, { ...options, skipUnchanged: true }), options.guard);
      },

      mkdir(path, { recursive = false, mode = 0o755, guard } = {}) {
        const key = resolvePath('/', path);
        return write(store => makeDirectories(store, key, { recursive, mode }), guard);
      },

      async addFolderTree(name, entries, { parent = '/', reuseMatching = false, exclusive = false, guard, updates = [] } = {}) {
        if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[/\\\x00-\x1f\x7f]/.test(name)) {
          throw new Error('Invalid folder name.');
        }
        const tree = validateVfsPreload(entries.map(({ path, value }) => {
          if (typeof path !== 'string') throw new Error('Invalid folder entry path.');
          return { path: '/' + path, value };
        }), { includeImplicitDirectories: false }).map(({ path, value }) => ({ path: path.slice(1), value }));
        const parentPath = directoryKey(resolvePath('/', parent));
        // Create the parent if needed, pick a free name, and write the complete tree atomically.
        return write(async store => {
          await makeDirectories(store, resolvePath('/', parent), { recursive: true });
          const keys = await vfsRequest(store.getAllKeys(vfsDirectoryRange(parentPath, true)));
          const names = new Set(keys.map(key => key.slice(parentPath.length).split('/')[0]));
          if (exclusive && names.has(name)) fail('EEXIST', parentPath + name);
          if (reuseMatching) {
            // Check for an unchanged tree in the same transaction that can create its replacement.
            for (const candidate of names) {
              if (candidate !== name && candidate.replace(/ \([1-9]\d*\)$/, '') !== name) continue;
              const folder = `${parentPath}${candidate}/`;
              if (await vfsRequest(store.getKey(folder)) === undefined) continue;
              if (await vfsRequest(store.count(vfsDirectoryRange(folder, true))) !== tree.length) continue;
              const records = await Promise.all(tree.map(({ path }) => vfsRequest(store.get(folder + path))));
              if (tree.every(({ value }, index) => records[index] && records[index].value === value)) return folder;
            }
          }
          let availableName = name;
          for (let number = 2; names.has(availableName); number += 1) {
            availableName = `${name} (${number})`;
          }
          const folder = `${parentPath}${availableName}/`;
          const mtime = Date.now();
          await vfsRequest(store.add({ id: folder, value: '', mtime }));
          for (const { path, value } of tree) await vfsRequest(store.add({ id: folder + path, fileId: newVfsGeneration(), value, mtime }));
          // Related files commit only with a newly created tree. A failed update rolls back the entire tree.
          for (const { path, update } of updates) {
            const key = resolvePath('/', path);
            if (key === '/' || path.endsWith('/') || key.startsWith(folder)) fail('EINVAL', key);
            await changeEntry(store, key, update, { implicitParents: true, skipUnchanged: true });
          }
          return folder;
        }, guard);
      },

      readdir(path, options) {
        return read(async (store) => {
          const { id } = await requireDirectory(store, resolvePath('/', path));
          const keys = await vfsRequest(store.getAllKeys(directoryRange(id)));
          return [...new Set(keys.filter((key) => key !== id).map((key) => key.slice(id.length).split('/')[0]))];
        }, options);
      },

      rm(path, { recursive = false, force = false, allowRoot = false, fileOnly = false, guard, expectedFile, expectedChild } = {}) {
        const key = resolvePath('/', path);
        return write(async (store) => {
          if (key === '/' && !(allowRoot && recursive)) fail('EBUSY', key);
          const record = await lookup(store, key);
          if (!record) {
            if (!force) fail('ENOENT', key);
            return;
          }
          const isDirectory = record.id.endsWith('/');
          if (expectedChild && (!isDirectory || (await vfsRequest(store.get(record.id + expectedChild.name)))?.value !== expectedChild.value)) fail('ESTALE', key);
          if (fileOnly && isDirectory) fail('EISDIR', key);
          if (!isDirectory && path.endsWith('/')) fail('ENOTDIR', key);
          checkFile(record, expectedFile);
          if (isDirectory && !recursive) {
            const range = directoryRange(record.id, true);
            if (await vfsRequest(store.getKey(range)) !== undefined) fail('ENOTEMPTY', key);
          }
          await vfsRequest(store.delete(isDirectory ? directoryRange(record.id, key === '/') : record.id));
        }, guard);
      },

      cp(src, dest, options) {
        return transfer(src, dest, { ...options, move: false });
      },

      mv(src, dest, options) {
        return transfer(src, dest, { ...options, move: true, recursive: true });
      },

      setMetadata(path, { guard, ...attr }) {
        return write(async (store) => {
          const record = await requireEntry(store, resolvePath('/', path));
          await metadata(store, record, attr);
        }, guard);
      }
    };
  }

  const emptyVfsDefaults = () => [];

  async function openVfsInstance({ databaseName, existingOnly, onBlocked, loadDefaults }, initialize) {
    if (typeof databaseName !== 'string' || !databaseName) throw new TypeError('Supply a nonempty database name.');
    if (typeof loadDefaults !== 'function') throw new TypeError('Supply a function to load default files.');
    const request = indexedDB.open(databaseName, 2);
    let missing = false, unsupported = false;
    let restoreStatus;
    request.onblocked = event => { restoreStatus = onBlocked?.(event); };
    request.onupgradeneeded = event => {
      if (event.oldVersion !== 0) {
        unsupported = true;
        request.transaction.abort();
        return;
      }
      if (existingOnly) {
        missing = true;
        request.transaction.abort();
        return;
      }
      const database = request.result;
      if (!database.objectStoreNames.contains('keyValueStore')) {
        database.createObjectStore('keyValueStore', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('metadata')) database.createObjectStore('metadata');
    };
    const db = await vfsRequest(request).catch(error => {
      if (unsupported) throw new Error('Unsupported workspace database version. The database was left untouched.');
      if (!missing || error.name !== 'AbortError') throw error;
      return null;
    }).finally(() => { if (typeof restoreStatus === 'function') restoreStatus(); });
    if (!db) return null;
    let vfs;
    try {
      vfs = new VirtualFileSystem(db);
      await initialize(db);
      return vfs;
    } catch (error) {
      if (vfs) vfs.close();
      else db.close();
      throw error;
    }
  }

  class VirtualFileSystem extends EventTarget {
    #database;
    #channel;

    static open({ databaseName = vfsDatabaseName, existingOnly = false, loadDefaults = emptyVfsDefaults, onBlocked } = {}) {
      return openVfsInstance({ databaseName, existingOnly, loadDefaults, onBlocked }, db => initializeVfsDatabase(db, loadDefaults));
    }

    constructor(database) {
      super();
      this.#database = database;

      // Some local-file contexts permit IndexedDB but restrict BroadcastChannel.
      if (globalThis.BroadcastChannel) {
        try {
          this.#channel = new BroadcastChannel('vfs:' + database.name);
          this.#channel.onmessage = () => this.dispatchEvent(new Event('change'));
        } catch { /* The views also refresh when the window regains focus. */ }
      }
      this.fileSystem = createVfsFileSystem(database, vfsDirectoryRange, () => this.#channel?.postMessage('change'));
      this.archive = createVfsArchive(this);
      database.onversionchange = () => this.close();
    }

    get databaseName() { return this.#database.name; }

    close() {
      this.#channel?.close();
      this.#channel = undefined;
      this.#database.close();
    }

    // Non-path keys belong to the original key/value API. Files use the checked filesystem engine.
    #changeKey(key, updater, { guard, expectedValue }, skipUnchanged) {
      return vfsTransaction(this.#database, 'readwrite', async store => {
        const previous = await vfsRequest(store.get(key));
        if (expectedValue !== undefined && previous?.value !== expectedValue) throw new Error('The stored value changed.');
        const value = updater(previous?.value);
        if (value && typeof value.then === 'function') throw new Error('VFS updates must be synchronous.');
        if (!skipUnchanged || !previous || previous.value !== value) {
          await vfsRequest(store.put({ ...previous, id: key, value, mtime: Math.max(Date.now(), (previous?.mtime ?? 0) + 1) }));
        }
        return value;
      }, guard);
    }

    async put(key, value, options = {}) {
      if (typeof key !== 'string' || !key.startsWith('/')) {
        await this.#changeKey(key, () => value, options, false);
        return;
      }
      await this.fileSystem.write(key, value, { ...options, preserveValue: true, implicitParents: true, directory: key.endsWith('/') });
    }

    update(key, updater, options = {}) {
      if (typeof key !== 'string' || !key.startsWith('/')) return this.#changeKey(key, updater, options, true);
      return this.fileSystem.update(key, updater, { ...options, implicitParents: true, directory: key.endsWith('/') });
    }

    async getasync(key) {
      const record = await vfsTransaction(this.#database, 'readonly', async store => {
        const exact = await vfsRequest(store.get(key));
        if (exact) return exact;
        if (typeof key === 'string' && key.startsWith('/')) {
          const path = this.fileSystem.resolvePath('/', key);
          const canonical = key.endsWith('/') && path !== '/' ? path + '/' : path;
          if (canonical !== key) return vfsRequest(store.get(canonical));
        }
      });
      if (!record) throw 'Key not found';
      return record.value;
    }

    get(key) { return this.getasync(key); }

    touch(path, options) {
      this.#absolute(path);
      return this.put(path, '', options);
    }

    #absolute(path) {
      if (typeof path !== 'string' || !path.startsWith('/')) throw new Error('Invalid path');
      return path;
    }

    rm(path, options) {
      return this.fileSystem.rm(this.#absolute(path), { ...options, fileOnly: !path.endsWith('/'), force: true });
    }

    cp(src, dest, options) {
      return this.fileSystem.cp(this.#absolute(src), this.#absolute(dest),
        { ...options, fileOnly: !src.endsWith('/'), recursive: src.endsWith('/'), implicitParents: true });
    }

    mv(src, dest, options) {
      return this.fileSystem.mv(this.#absolute(src), this.#absolute(dest),
        { ...options, fileOnly: !src.endsWith('/'), implicitParents: true });
    }

    ls(path) {
      if (!path.endsWith('/')) {
        throw new Error('Invalid directory path');
      }
      return this.fileSystem.entries(path, { includeSelf: true });
    }

    normalizeDirPath(path) {
      if (!path || path === '/') {
        return '/';
      }
      if (!path.startsWith('/')) {
        throw new Error('Invalid directory path');
      }
      const directory = this.fileSystem.resolvePath('/', path);
      return directory === '/' ? directory : directory + '/';
    }

    parentDir(path) {
      if (!path || path === '/') {
        return '/';
      }
      if (!path.startsWith('/')) {
        throw new Error('Invalid path');
      }
      if (path.endsWith('/')) {
        return this.normalizeDirPath(path);
      }
      const index = path.lastIndexOf('/');
      return index <= 0 ? '/' : path.substring(0, index + 1);
    }

    baseName(path) {
      if (!path || path === '/') {
        return '';
      }
      const trimmed = path.endsWith('/') ? path.slice(0, -1) : path;
      const parts = trimmed.split('/').filter(Boolean);
      return parts[parts.length - 1] || '';
    }

    async mkdir(path, options) {
      const directory = this.normalizeDirPath(path);
      await this.fileSystem.mkdir(directory, { ...options, recursive: true });
      return directory;
    }

    async readFolderTree(path) {
      const folder = this.normalizeDirPath(path);
      return new Promise((resolve, reject) => {
        const transaction = this.#database.transaction('keyValueStore', 'readonly');
        const request = transaction.objectStore('keyValueStore').getAll(vfsDirectoryRange(folder));
        request.onsuccess = () => resolve(request.result
          .filter(({ id }) => id !== folder)
          .map(({ id, value }) => ({ path: id.slice(folder.length), value })));
        request.onerror = () => reject(request.error);
      });
    }

    addFolderTree(name, entries, options) {
      return this.fileSystem.addFolderTree(name, entries, options);
    }

    deleteTree(path, options) {
      return this.fileSystem.rm(this.#absolute(path), { ...options, force: true, recursive: path.endsWith('/'),
        fileOnly: !path.endsWith('/'), allowRoot: path === '/' });
    }

    async moveTree(src, destDir, options) {
      this.#absolute(src);
      const name = this.baseName(src);
      if (!name) return src;
      const directory = src.endsWith('/');
      const dest = this.normalizeDirPath(destDir) + name + (directory ? '/' : '');
      await this.fileSystem.mv(src, dest, { ...options, fileOnly: !directory, mergeDirectories: true });
      return dest;
    }

    cat(path) {
      // Display the contents of a file at the specified path.
      if (path.endsWith('/')) {
        throw new Error('Invalid file path');
      }
      return this.getasync(path).then(value => console.log(value));
    }

    async find(pattern) {
      const expression = new RegExp(pattern);
      const matches = (await this.ls('/')).map(path => '/' + path).filter(path => expression.test(path));
      console.log(matches.join('\n'));
    }

  }

  async function openVfs(options) {
    const vfs = await VirtualFileSystem.open(options);
    globalThis.vfs = vfs;
    return vfs;
  }

  Object.assign(globalThis, { VirtualFileSystem, openVfs });
  if (globalThis.document?.currentScript?.hasAttribute('data-vfs-workspace')) {
    globalThis.vfsReady = openVfs();
    // A deferred UI may still be loading when the browser denies storage.
    globalThis.vfsReady.catch(() => {});
  }
})();
