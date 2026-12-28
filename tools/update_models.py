"""Validate Deck2000 v1 assemblies and bundle them for offline use."""

import json
import math
import re
import subprocess
from pathlib import Path

if __package__:
    from .mechanics import audit, validate_connections
    from .mesh_bundle import MeshBundle
else:
    from mechanics import audit, validate_connections
    from mesh_bundle import MeshBundle

DOCS = Path(__file__).resolve().parents[1] / "docs"
IDENTIFIER = re.compile(r"[a-z0-9][a-z0-9_-]*")


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key {key!r}")
        result[key] = value
    return result


def check_fields(obj, label, required, optional=()):
    if not isinstance(obj, dict):
        raise ValueError(f"{label} must be an object")
    missing = required - obj.keys()
    if missing:
        raise ValueError(f"{label} missing {', '.join(sorted(missing))}")
    extra = obj.keys() - required - set(optional)
    if extra:
        raise ValueError(f"{label} has unknown fields {', '.join(sorted(extra))}")


def check_id(value, label):
    if not isinstance(value, str) or not IDENTIFIER.fullmatch(value):
        raise ValueError(f"{label} must match {IDENTIFIER.pattern}")


def finite_number(value):
    # JSON booleans are Python integers. Coordinates must fit in a JS Number.
    if type(value) not in (int, float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def check_vector(value, label):
    if not isinstance(value, list) or len(value) != 3 or not all(map(finite_number, value)):
        raise ValueError(f"{label} must contain three finite numbers")


def validate(model, directory, part_files, helpers, variants, mechanics=None):
    check_fields(model, "model", {"version", "id", "name", "units", "instances"},
                 {"$schema", "description", "mechanics", "mechanism"})
    if not finite_number(model["version"]) or model["version"] != 1:
        raise ValueError("version must be 1")
    if model["units"] != "mm":
        raise ValueError("units must be 'mm'")
    check_id(model["id"], "id")
    if model["id"] != directory:
        raise ValueError(f"id must match directory {directory!r}")
    if not isinstance(model["name"], str) or not model["name"].strip():
        raise ValueError("name must be a non-empty string")
    for key in ("$schema", "description"):
        if key in model and not isinstance(model[key], str):
            raise ValueError(f"{key} must be a string")
    instances = model["instances"]
    if not isinstance(instances, list) or not instances:
        raise ValueError("instances must be a non-empty array")

    seen = set()
    for index, item in enumerate(instances):
        label = f"instances[{index}]"
        check_fields(item, label, {"id", "position", "rotation"},
                     {"part", "helper", "variant", "color"})
        check_id(item["id"], f"{label}.id")
        if item["id"] in seen:
            raise ValueError(f"{label}.id duplicates {item['id']!r}")
        seen.add(item["id"])
        if ("helper" in item) == ("part" in item):
            raise ValueError(f"{label} requires exactly one of part or helper")
        if "helper" in item:
            check_id(item["helper"], f"{label}.helper")
            if item["helper"] not in helpers:
                raise ValueError(f"{label}.helper unknown helper {item['helper']!r}")
            if "variant" in item:
                raise ValueError(f"{label}.variant requires a part")
        else:
            check_id(item["part"], f"{label}.part")
            for suffix in (".obj", ".stl"):
                filename = item["part"] + suffix
                if filename not in part_files:
                    raise ValueError(f"{label}.part missing docs/parts/{filename}")
            if "variant" in item:
                check_id(item["variant"], f"{label}.variant")
                if item["variant"] not in variants:
                    raise ValueError(f"{label}.variant missing variants/{item['variant']}.obj")
        if "color" in item and not re.fullmatch(r"#[a-fA-F0-9]{6}", str(item["color"])):
            raise ValueError(f"{label}.color must be a #RRGGBB string")
        for key in ("position", "rotation"):
            check_vector(item[key], f"{label}.{key}")
    if "mechanics" in model:
        if mechanics is None:
            raise ValueError("mechanics requires the mechanical library")
        validate_connections(model, mechanics)
    if "mechanism" in model:
        # Share actuator capabilities, linkage and stop validation with the
        # editor. No Node process is needed for an ordinary static assembly.
        check = subprocess.run(
            ["node", str(Path(__file__).with_name("validate_mechanism.cjs"))],
            input=json.dumps(model, allow_nan=False), capture_output=True, text=True,
        )
        if check.returncode:
            raise ValueError(f"mechanism: {check.stderr.strip()}")


def read_helpers(folder, geometry):
    for path in folder.glob("*.stl"):
        raise ValueError(f"{path}: helpers must use OBJ only")
    library = folder / "library.json"
    if not library.exists():
        return {}
    helpers = json.loads(library.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
    if not isinstance(helpers, dict):
        raise ValueError(f"{library} must contain an object")
    products = folder / 'aluminium-struts_10x10.json'
    articles = json.loads(products.read_text(encoding='utf-8'), object_pairs_hook=unique_keys) if products.exists() else {}
    covered = set()
    for key, entry in helpers.items():
        check_id(key, "helper id")
        check_fields(entry, key, {"name", "description", "credit", "source", "license", "changes"},
                     {"facet", "facetName", "articles", "spec", "color", "licenseId", "placement", "previewRotation", "pairedWith"})
        if "pairedWith" in entry:
            partner = entry["pairedWith"]
            check_id(partner, key + ".pairedWith")
            if partner == key or helpers.get(partner, {}).get("pairedWith") != key:
                raise ValueError(f"{key} needs a reciprocal link to {partner}")
        if "facet" in entry:
            check_id(entry["facet"], key + ".facet")
        if "previewRotation" in entry:
            check_vector(entry["previewRotation"], key + ".previewRotation")
        if not all(isinstance(v, str) and v.strip() for k,v in entry.items() if k not in ('articles','placement','previewRotation')):
            raise ValueError(f"{key} requires non-empty attribution and metadata")
        if 'color' in entry and not re.fullmatch(r'#[a-fA-F0-9]{6}', entry['color']):
            raise ValueError(f"{key} invalid preview color")
        if "articles" in entry:
            numbers = entry["articles"]
            if not isinstance(numbers, list) or not numbers or len(set(numbers)) != len(numbers):
                raise ValueError(f"{key} invalid article list")
            for sku in numbers:
                if sku not in articles or not articles[sku]['url'].startswith('https://www.makerbeam.com/'):
                    raise ValueError(f"{key} unknown article {sku}")
            if entry["source"] != articles[numbers[0]]["url"]:
                raise ValueError(f"{key} wrong primary article")
            entry["articles"] = {n: articles[n]["url"] for n in numbers}
            entry["primary"] = numbers[0]
            covered.update(numbers)
        if not entry["source"].startswith("https://") and entry["source"] != "parts/mechanics.json":
            raise ValueError(f"{key} requires an HTTPS source URL")
        license_id = entry.get("licenseId", key)
        check_id(license_id, "license id")
        if not (folder / f"{license_id}.LICENSE.txt").is_file():
            raise ValueError(f"{key} is missing its license file")
        group = entry.get("facet")
        if group == "pcb":
            sample = folder / "fit" / f"{key}.stl"
            if not sample.is_file():
                raise ValueError(f"{key} is missing its fit sample")
            entry["fitSample"] = sample.relative_to(folder.parent).as_posix()
        if group not in ("controllers", "displays", "power", "connector", "pcb"):
            group = "boards" if key.startswith("electronics_") else "hardware"
        entry["obj"] = geometry.add((folder / f"{key}.obj").read_bytes(), group)
        # A kit download combines the helpers that the editor places separately.
        companion = entry.get("placement", {}).get("companion")
        if companion is not None:
            check_fields(companion, key + ".companion", {"helper", "position", "rotation"})
            check_id(companion["helper"], key + ".companion.helper")
            if companion["helper"] == key or companion["helper"] not in helpers:
                raise ValueError(f"{key} needs a separate companion helper")
            for field in ("position", "rotation"):
                check_vector(companion[field], key + ".companion." + field)
            entry["kitObj"] = geometry.add((folder / "kits" / f"{key}.obj").read_bytes(), group)
        # Assemblies and fit checks use the nominal envelope. Only load the
        # higher resolution thread mesh when viewing standalone hardware.
        detail = folder / "details" / f"{key}.obj"
        if detail.is_file():
            entry["detailObj"] = geometry.add(detail.read_bytes(), "threads")
            entry["changes"] += " The catalog OBJ shows an illustrative right-hand thread. Assemblies use a smooth fit envelope."
    missing = {n for n, article in articles.items() if 'service' not in article} - covered
    if missing:
        raise ValueError(f"Unmapped articles: {sorted(missing)}")
    return helpers


def update_catalog(docs):
    folder = docs / "models"
    part_files = {p.name for p in (docs / "parts").iterdir() if p.is_file()}
    helper_geometry = MeshBundle(docs / "components")
    variant_geometry = MeshBundle(folder)
    helpers = read_helpers(docs / "components", helper_geometry)
    spec = docs / "parts" / "mechanics.json"
    mechanics = None
    if spec.exists():
        mechanics = json.loads(spec.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
        audit(mechanics, docs, helpers)
    models = {}
    meshes = {}
    for path in sorted(folder.glob("*/model.json")):
        try:
            model = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
            variants = {p.stem: p for p in (path.parent / "variants").glob("*.obj")}
            validate(model, path.parent.name, part_files, helpers, variants, mechanics)
            for item in model["instances"]:
                if "variant" in item:
                    name = item["variant"]
                    meshes[f"{model['id']}/{name}"] = variant_geometry.add(variants[name].read_bytes(), "variants")
        except ValueError as error:
            raise ValueError(f"{path}: {error}") from error
        models[model["id"]] = model

    # Only replace the catalog after every model has passed validation.
    helper_geometry.write()
    variant_geometry.write()
    source = (
        "// Generated by tools/update_models.py from docs/models/*/model.json.\n"
        "const variantCatalog = " + json.dumps(meshes, indent=2) + ";\n"
        "const modelCatalog = " + json.dumps(models, indent=2, allow_nan=False) + ";\n"
    )
    if (docs / "components").is_dir():
        library = "// Generated by tools/update_models.py from docs/components/.\n"
        library += "const mechanicsCatalog = " + json.dumps(mechanics, indent=2, allow_nan=False) + ";\n"
        library += "const helperCatalog = " + json.dumps(helpers, indent=2) + ";\n"
        (docs / "components" / "catalog.js").write_text(library, encoding="utf-8", newline="\n")
    (folder / "catalog.js").write_text(source, encoding="utf-8", newline="\n")
    return len(models)


if __name__ == "__main__":
    try:
        count = update_catalog(DOCS)
    except (ValueError, OSError, KeyError, TypeError) as error:
        raise SystemExit(str(error))
    print(f"Bundled {count} models in docs/models/catalog.js")
