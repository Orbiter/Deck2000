"""Keep catalog metadata small. Classic scripts also load from file://."""
import base64
import gzip
import hashlib
import json


class MeshBundle:
    def __init__(self, folder):
        self.folder = folder
        self.groups = {}

    def add(self, data, group):
        key = hashlib.sha256(data).hexdigest()[:24]
        meshes = self.groups.setdefault(group, {})
        if key not in meshes:
            compressed = gzip.compress(data, compresslevel=9, mtime=0)
            meshes[key] = base64.b64encode(compressed).decode("ascii")
        return {"src": f"{self.folder.name}/mesh-{group}.js", "key": key}

    def write(self):
        for group, meshes in self.groups.items():
            text = "// Generated mesh data for the offline viewer. Each entry is gzip + base64.\n"
            text += "document.currentScript.meshes = " + json.dumps(meshes, indent=2) + ";\n"
            (self.folder / f"mesh-{group}.js").write_text(text, encoding="utf-8", newline="\n")
