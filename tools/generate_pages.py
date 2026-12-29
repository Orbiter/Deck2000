"""Build the static HTML from the offline catalogs and check every local page."""

import argparse
import gzip
import json
import subprocess
import sys
import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

DOCS = Path(__file__).resolve().parents[1] / "docs"
ORIGIN = "https://" + (DOCS / "CNAME").read_text().strip()


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.links = []
        self.anchors = set()
        self.author_links = []
        self.authors = []
        self.ids = set()
        self.canonicals = []
        self.refreshes = []
        self.section = None
        self.menu_links = []
        self.descriptions = []
        self.robots = []
        self.noindex = False
        self.headings = 0
        self.titles = []
        self.social = {}
        self.snippets = []
        self.pin_tables = []
        self.power = []
        self.troubleshooting = []
        self.code_heading = []
        self.step_text = []
        self.in_list = False
        self.numbered_card = False
        self.images = []
        self.scripts = {}
        self.downloads = []
        self.wiring_cards = {}
        self.wiring_target = None
        self.schema = []
        self.capture = None
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        if tag == "header":
            self.section = info.get("data-section")
        if tag == "a" and "href" in info:
            if info.get("class") in ("diagram-card", "wiring-sample"):
                self.wiring_target = info["href"]
            self.anchors.add(info["href"])
            if info.get("rel") == "author":
                self.author_links.append(info["href"])
            if "download" in info:
                self.downloads.append(info["href"])
            if "data-view" in info:
                self.menu_links.append(info["href"])
        if "id" in info:
            self.ids.add(info["id"])
        if tag == "meta" and info.get("name") == "author":
            self.authors.append(info["content"])
        if tag == "meta" and info.get("name") == "robots":
            self.robots.append(info["content"])
            self.noindex = info["content"] == "noindex"
        if tag == "meta" and info.get("http-equiv", "").lower() == "refresh":
            self.refreshes.append(info["content"])
        if tag == "h1":
            self.headings += 1
        if tag == "title" and not self.titles:
            self.capture = self.titles
        if tag == "script" and info.get("type") == "application/ld+json":
            self.capture = self.schema
        if tag == "script" and "src" in info:
            self.scripts[info["src"]] = "defer" in info
        if tag == "meta" and info.get("name") == "description":
            self.descriptions.append(info["content"])
        if tag == "meta":
            field = info.get("property") or info.get("name", "")
            if field.startswith(("og:", "article:", "twitter:")):
                attribute = "name" if field.startswith("twitter:") else "property"
                assert info.get(attribute) == field and field not in self.social, field
                assert info["content"].strip(), field
                self.social[field] = info["content"]
        if tag == "pre":
            self.snippets.append([])
            self.capture = self.snippets[-1]
        if tag == "ol":
            self.in_list = True
        if tag == "h3":
            self.card_heading = []
            self.capture = self.card_heading
            if info.get("id") == "example-code":
                self.code_heading = self.card_heading
        if tag == "p" and info.get("id") == "power":
            self.capture = self.power
        if tag == "p" and "troubleshooting" in self.ids and not self.troubleshooting:
            self.capture = self.troubleshooting
        if tag == "table" and info.get("id", "").startswith("pin-table-"):
            self.pin_tables.append([])
        if tag == "tr" and self.pin_tables:
            self.pin_tables[-1].append([])
        if tag in ("th", "td") and self.pin_tables:
            self.pin_tables[-1][-1].append([])
            self.capture = self.pin_tables[-1][-1][-1]
        if (tag == "li" and self.in_list) or (tag == "p" and self.numbered_card):
            self.step_text.append([])
            self.capture = self.step_text[-1]
            self.numbered_card = False
        if tag == "meta" and info.get("property") == "og:image":
            self.links.append(info["content"])
        if tag == "link" and info.get("rel") == "canonical":
            self.canonicals.append(info["href"])
        elif tag in ("a", "link") and "href" in info:
            self.links.append(info["href"])
        if "src" in info:
            self.links.append(info["src"])
        if tag == "img":
            if self.wiring_target:
                self.wiring_cards[self.wiring_target] = info["src"]
            assert info["alt"].strip(), info["src"]
            assert info["decoding"] == "async", info["src"]
            assert int(info["width"]) > 0 and int(info["height"]) > 0, info["src"]
            if self.images:
                assert info["loading"] == "lazy" and info.get("fetchpriority") != "high", info["src"]
            else:
                assert info["loading"] == "eager" and info["fetchpriority"] == "high", info["src"]
            if info["src"].endswith(".webp"):
                assert info["width"] == info["height"] == "1200", info["src"]
            self.images.append(info["src"])

    def handle_data(self, data):
        if self.capture is not None:
            self.capture.append(data)

    def handle_endtag(self, tag):
        if tag == "a":
            self.wiring_target = None
        if tag == "ol":
            self.in_list = False
        if tag == "h3":
            self.numbered_card = bool(re.match(r"^\d{2}\s", "".join(self.card_heading)))
        if tag in ("title", "script", "pre", "li", "p", "h3", "th", "td"):
            self.capture = None


def raster_size(path):
    with path.open("rb") as stream:
        header = stream.read(30)
    if path.suffix == ".png":
        assert header[:8] == b"\x89PNG\r\n\x1a\n" and header[12:16] == b"IHDR", path
        return int.from_bytes(header[16:20], "big"), int.from_bytes(header[20:24], "big")
    # Transparent WebP previews use 24-bit canvas sizes minus one.
    assert path.suffix == ".webp" and header[8:16] == b"WEBPVP8X", path
    return int.from_bytes(header[24:27], "little") + 1, int.from_bytes(header[27:30], "little") + 1


def check_social(page, data):
    tags, url = page.social, data["url"]
    assert tags["og:url"] == url and tags["og:site_name"] == "Deck2000", url
    assert tags["og:locale"] == "en_US", url
    assert tags["og:title"] == data["name"] and tags["og:description"] == data["description"], url
    article = data["mainEntity"].get("@type") == "TechArticle"
    assert tags["og:type"] == ("article" if article else "website"), url
    if article:
        assert tags["article:author"] == ORIGIN + "/impressum.html", url
        section = ("Programming" if url.endswith("/controller-programming.html") else
                   "Pinouts" if "/pinouts/" in url else "Wiring" if "/wiring/" in url else "Build guides")
        assert tags["article:section"] == section, url
    else:
        assert not any(key.startswith("article:") for key in tags), url
    image = tags["og:image"]
    assert image == tags["og:image:secure_url"] and image.startswith(ORIGIN + "/"), url
    if article and "/wiring/" in url:
        devices = data["mainEntity"]["about"][1:]
        assert image in {ORIGIN + "/previews/" + Path(d["url"]).stem + ".webp" for d in devices}, url
    elif article and "/pinouts/" in url:
        board = data["mainEntity"]["about"][0]
        assert image == ORIGIN + "/previews/" + Path(board["url"]).stem + ".webp", url
    elif data["@type"] == "AboutPage":
        assert image == ORIGIN + "/apple-touch-icon.png", url
    else:
        assert image == data["primaryImageOfPage"]["contentUrl"], url
    path = DOCS / urlsplit(image).path.lstrip("/")
    assert tags["og:image:type"] == "image/" + path.suffix[1:], url
    width, height = raster_size(path)
    assert (int(tags["og:image:width"]), int(tags["og:image:height"])) == (width, height), url
    assert tags["twitter:card"] == ("summary_large_image" if width >= 600 else "summary"), url
    assert tags["twitter:site"] == tags["twitter:creator"] == "@orbiterlab", url
    for field in ("title", "description", "image", "image:alt"):
        assert tags["twitter:" + field] == tags["og:" + field], url


def check_image(image):
    src = image["contentUrl"]
    media = {".webp": "image/webp", ".svg": "image/svg+xml", ".png": "image/png"}
    assert image["@type"] == "ImageObject" and image["encodingFormat"] == media[Path(src).suffix], src
    assert image["caption"].strip() and image["description"].strip(), src
    if src.endswith(".webp"):
        assert image["width"] == image["height"] == 1200, src
    elif "/wiring/diagrams/" in src:
        assert (image["width"], image["height"]) == (960, 600), src


def check_wiring_parts(page, article, url):
    def target(node, anchor):
        assert node["url"] == url + "#" + anchor and anchor in page.ids, (url, anchor)

    assert article["author"]["@id"] == ORIGIN + "/impressum.html#michael-christen", url
    assert article["dependencies"] == "".join(page.power), url
    parts = article["hasPart"]
    procedure = parts[0]
    target(procedure, "wiring-steps")
    assert procedure["@type"] == "HowTo" and procedure["description"], url
    assert procedure["tool"][0]["url"] == article["about"][0]["url"], url
    assert all(t["@type"] == "HowToTool" and t["name"] for t in procedure["tool"]), url
    diagrams, setup = procedure["step"]
    target(setup, "setup")
    for pos, section in enumerate((diagrams, setup), 1):
        assert section["@type"] == "HowToSection" and section["position"] == pos, url
        for i, step in enumerate(section["itemListElement"], 1):
            assert step["@type"] == "HowToStep" and step["position"] == i, url
            target(step, ("diagram-" if pos == 1 else "setup-step-") + str(i))
    drawings = diagrams["itemListElement"]
    assert len(drawings) == len(article["image"]), url
    for step, image in zip(drawings, article["image"]):
        assert step["image"] == image["contentUrl"], url
        svg = ET.parse(DOCS / urlsplit(step["image"]).path.lstrip("/")).getroot()
        assert step["name"] == svg.get("aria-label") == image["caption"], url
        # The last two top-level SVG labels are the sheet note and common warning.
        assert step["text"] == svg.findall("{*}text")[-2].text, url
    assert [s["text"] for s in setup["itemListElement"]] == ["".join(t) for t in page.step_text], url
    tables = [part for part in parts if part["@type"] == "Table"]
    assert len(tables) == len(page.pin_tables) > 0, url
    for i, (table, rows) in enumerate(zip(tables, page.pin_tables), 1):
        target(table, f"pin-table-{i}")
        assert table["text"] == "\n".join("\t".join("".join(c) for c in row) for row in rows), url
    tips = [part for part in parts if part["@type"] == "WebPageElement"]
    assert len(tips) == int(bool(page.troubleshooting)), url
    if tips:
        target(tips[0], "troubleshooting")
        assert tips[0]["text"] == "".join(page.troubleshooting), url
    examples = [part for part in parts if part["@type"] == "SoftwareSourceCode"]
    assert len(examples) == len(page.snippets), url
    if examples:
        example, = examples
        target(example, "example-code")
        assert example["name"] == "".join(page.code_heading) and example["programmingLanguage"], url
        assert example["text"] == "".join(page.snippets[0]), url
        assert example["about"]["@id"] == article["about"][0]["@id"], url


def check_article(page, data):
    url = data["url"]
    article = data["mainEntity"]
    assert article["@type"] == "TechArticle" and article["mainEntityOfPage"]["@id"] == data["@id"], url
    targets = {urljoin(url, link) for link in page.anchors}
    for subject in article["about"]:
        assert subject["url"] in targets, url
    for source in article.get("citation", []):
        assert source["url"] in targets, url
    images = article["image"]
    wiring = "/wiring/" in url
    expected = [file for file in page.downloads if file.endswith(".svg")] if wiring else page.images
    assert images[0] == data["primaryImageOfPage"], url
    assert [image["contentUrl"] for image in images] == [urljoin(url, src) for src in expected], url
    for image in images:
        check_image(image)
    if wiring:
        check_wiring_parts(page, article, url)
        return
    steps, snippets, files = [], [], set()
    for part in article["hasPart"]:
        if part["@type"] == "SoftwareSourceCode":
            if "url" in part:
                files.add(part["url"])
            else:
                snippets.append(part["text"])
            continue
        assert part["@type"] == "HowTo" and part["name"] and part["step"], url
        for i, step in enumerate(part["step"], 1):
            assert step["@type"] == "HowToStep" and step["position"] == i, url
            steps.append(step["text"])
    assert steps and steps == [" ".join("".join(parts).split()) for parts in page.step_text], url
    assert snippets == ["".join(lines) for lines in page.snippets], url
    assert files == {link for link in targets if link.endswith((".ino", ".py"))}, url


def check_object(page, data):
    url = data["url"]
    subject = data["about"]
    physical = any(section in url for section in ("/construction/", "/electronics/"))
    if physical:
        assert subject["@type"] == "Product" and subject["@id"] == subject["url"] + "#product", url
        assert subject["additionalProperty"]["@type"] == "PropertyValue", url
        assert not {"offers", "review", "aggregateRating"}.intersection(subject), url
        if "brand" in subject:
            assert subject["brand"]["@type"] == "Brand" and subject["brand"]["name"] in subject["name"], url
        model = subject["subjectOf"]
        assert model["about"]["@id"] == subject["@id"], url
        assert model["creditText"] and "creator" not in model, url
        if url == subject["url"]:
            notes = {urljoin(url, link) for link in page.anchors if link.endswith(".LICENSE.txt")}
            assert notes == {model.get("license") or model.get("usageInfo")}, url
    else:
        model = subject
        assert model["creator"]["name"] and model["license"] in page.links, url
    assert model["@type"] == "3DModel" and model["@id"] == subject["url"] + "#model", url
    assert data["mainEntity"]["@id"] == (subject if url == subject["url"] else model)["@id"], url
    assert model["thumbnailUrl"] == model["image"] == data["image"], url
    assert model["description"].strip() and model["inLanguage"] == data["inLanguage"], url
    assert model["isAccessibleForFree"] is True, url
    formats = {".obj": "model/obj", ".stl": "model/stl", ".json": "application/json"}
    downloads = {urljoin(url, link) for link in page.downloads}
    for media in model["encoding"]:
        target = media["contentUrl"]
        assert media["@type"] == "MediaObject" and target in downloads, url
        file = DOCS / urlsplit(target).path.lstrip("/")
        assert media["encodingFormat"] == formats[file.suffix], url
        assert media["contentSize"] == f"{file.stat().st_size} bytes", url
    fit_sample = "/electronics/prototyping-pcb-" in url
    expected = {".stl", ".obj"} if "/parts/" in url or fit_sample else {".obj"} if physical else {".json"}
    assert {Path(m["contentUrl"]).suffix for m in model["encoding"]} == expected, url


def read_sitemap():
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9",
          "image": "http://www.google.com/schemas/sitemap-image/1.1"}
    sitemap = {}
    for entry in ET.parse(DOCS / "sitemap.xml").findall("sm:url", ns):
        url = entry.findtext("sm:loc", namespaces=ns)
        assert url and url not in sitemap, url
        images = [i.findtext("image:loc", namespaces=ns) for i in entry.findall("image:image", ns)]
        assert len(images) == len(set(images)) <= 1000, url
        sitemap[url] = set(images)
    return sitemap


def check_site():
    sitemap = read_sitemap()
    urls = sitemap.keys()
    assert f"Sitemap: {ORIGIN}/sitemap.xml" in (DOCS / "robots.txt").read_text()
    pages = {}
    subjects = {}
    memberships = {}
    references = set()
    titles = set()
    descriptions = set()
    home = ORIGIN + "/deck2000_models.html"
    impressum = ORIGIN + "/impressum.html"
    creator_id = impressum + "#michael-christen"
    menu = ORIGIN + "/lib/menu.html"
    assert ET.parse(DOCS / "img/github.svg").getroot().tag == "{http://www.w3.org/2000/svg}svg"
    assert '../img/github.svg' in (DOCS / "lib/library.css").read_text()
    entry = Page(DOCS / "index.html")
    assert entry.refreshes == ["0; url=deck2000_models.html"]
    assert entry.canonicals == [home] and entry.anchors == {"deck2000_models.html"}
    assert home in urls and not entry.noindex
    def check_application(page, path):
        order = list(page.scripts)
        required = ["lib/resources.js", "lib/workspace/vfs.js", "lib/workspace/files.js"]
        if path.name != "explorer.html":
            required.extend(["lib/design-store.js", "lib/design-recovery.js"])
        if path.name in ("user_circuits.html", "simulation.html"):
            assert {"wb-design", "wb-laboratory", "sim-open-program", "wb-robot", "wb-analysis",
                    "source-guide", "circuit-done", "wb-panels", "copy-circuit", "download-circuit"} <= page.ids, path
            assert {"bench", "wb-project", "wb-tree", "wb-inspector", "wb-time", "wb-model", "circuit-board",
                    "leg-stage", "sim-run", "sim-step", "sim-replay", "sim-code", "sim-model-scene"} <= page.ids
            assert page.scripts["lib/workbench-tools.js"] and page.scripts["lib/workbench.js"]
            assert {"lib/workbench.css", "lib/laboratory.css"} <= set(page.links)
            assert {"wb-lab", "lab-tool", "lab-pin", "lab-value", "lab-plot", "lab-burst",
                    "lab-protocol", "lab-export", "lab-channel"} <= page.ids
            assert {"wb-opt", "sim-opt-goals", "wb-tolerance", "sim-tolerance-output", "wb-debug", "sim-debug", "sim-debug-into", "wb-electrical", "sim-electrical-chart", "wb-world", "sim-moving", "wb-mechanics", "sim-rigid", "sim-rigid-support", "sim-rigid-mark", "sim-rigid-apply"} <= page.ids, path
            assert {"wb-measurements", "me-text", "me-map", "me-preview", "me-connect", "me-save", "me-log"} <= page.ids
            assert page.scripts["lib/measurement-view.js"]
            assert {"wb-twin", "twin-run", "twin-result", "twin-lock", "twin-trial", "twin-export"} <= page.ids
            assert page.scripts["lib/twin-view.js"]
            assert page.scripts["lib/laboratory.js"] and page.scripts["lib/laboratory-view.js"]
        if path.name in ("ide.html", "user_circuits.html", "simulation.html"):
            # check_architecture.cjs verifies the complete editor script order.
            assert {"wb-scenes", "wb-model", "wb-views", "wb-timeline", "wb-prev", "wb-next", "wb-time",
                    "wb-latest", "wb-mechanics", "wb-world", "wb-lab", "lab-tool", "lab-pin", "lab-plot",
                    "lab-export", "wb-instrument-toggle"} <= page.ids, path
            assert "lib/laboratory.css" in page.links and page.scripts["lib/circuit-perspectives.js"], path
            assert {"program-verify", "program-compile", "program-builds", "program-debug", "program-result", "program-download", "program-deploy", "sim-hardware"} <= page.ids, path
            if path.name != "ide.html":
                assert {"sim-open-program", "sim-edit-source", "program-editor", "program-code", "program-save", "program-verify"} <= page.ids, path
            assert {"sim-channel", "sim-observations", "sim-channel-export"} <= page.ids, path
        assert [src for src in order if src in required] == required, path
        assert all(page.scripts[src] for src in required), path
        assert not any(src.startswith("lib/simulation/") for src in order), path

    workspace = {DOCS / name for name in ("explorer.html", "ide.html")}
    workbench = ORIGIN + "/simulation.html"
    personal = {ORIGIN + "/user_" + kind + ".html" for kind in ("models", "circuits")}
    for path in workspace:
        page = Page(path)
        check_application(page, path)
        url = ORIGIN + "/" + path.name
        assert page.noindex and page.headings == 1 and not page.refreshes and url not in urls, path
        assert page.canonicals == [url] and page.authors == ["Michael Christen"], path
        assert page.anchors == {"impressum.html"} and not page.menu_links and not page.section, path
        assert page.social["og:title"] == page.social["twitter:title"] == page.titles[0], path
        assert json.loads("".join(page.schema))[0]["mainEntity"]["@type"] == "WebApplication", path
        assert {"lib/library.css", "lib/menu.html", "lib/workspace/workspace.css"} <= set(page.links), path
        assert page.scripts["lib/site-header.js"] is False and page.scripts["lib/workspace/vfs.js"], path
        assert all(defer for src, defer in page.scripts.items() if src != "lib/site-header.js"), path
        if path.name == "ide.html":
            assert {"studio-circuit", "studio-program", "studio-assign",
                    "sim-run", "circuit-board", "sim-serial", "sim-serial-input", "sim-serial-send", "sim-robot",
                    "sim-preview", "sim-opt", "sim-opt-run", "sim-tolerance", "sim-tolerance-run", "sim-study", "sim-study-body", "sim-debug", "sim-debug-start", "sim-debug-code", "sim-electrical", "sim-electrical-apply", "sim-collisions", "sim-rigid", "sim-rigid-apply", "sim-imu-progress", "sim-mobile", "sim-clear-mobile", "sim-model-scene", "sim-inputs"} <= page.ids, path
            assert page.scripts["lib/workspace/studio-simulation.js"] and "lib/designs.css" in page.links, path
        for link in page.links:
            if link.startswith("https://github.com/Orbiter/Deck2000/blob/main/LICENSE"):
                continue
            assert (DOCS / link).is_file() and (DOCS / link) not in workspace, (path, link)
    for path in DOCS.rglob("*.html"):
        if path == DOCS / "index.html" or path in workspace:
            continue
        url = ORIGIN + "/" + path.relative_to(DOCS).as_posix()
        assert url in personal or url in (home, ORIGIN + "/deck2000_parts.html") or re.fullmatch(
            r"/(?:[a-z]+/)?[a-z0-9]+(?:-[a-z0-9]+)*\.html", urlsplit(url).path), url
        page = pages[url] = Page(path)
        assert not page.refreshes, url
        if url == menu:
            assert page.noindex and page.menu_links, url
            assert impressum not in {urljoin(url, link) for link in page.anchors}
            destinations = {urljoin(url, link) for link in page.menu_links}
            assert personal <= destinations <= set(urls) | personal, url
            continue
        assert page.authors == ["Michael Christen"], url
        if url != impressum:
            assert [urljoin(url, link) for link in page.author_links] == [impressum], url
        assert not page.menu_links, f"Keep the shared menu out of {url}"
        if not url.endswith("-build-guide.html"):
            assert page.section, url
            links = [urljoin(url, link) for link in page.links]
            assert links.count(ORIGIN + "/lib/site-header.js") == 1, url
            target = menu if url == impressum else menu + "#nav-" + page.section
            assert target in links, url
        assert page.canonicals == [url], url
        assert len(page.descriptions) == 1 and page.descriptions[0].strip(), url
        description = page.descriptions[0]
        assert description not in descriptions, url
        descriptions.add(description)
        assert description == description.strip() and description.endswith((".", "!", "?")), url
        assert not description.endswith("...") and "…" not in description, url
        if path.parent == DOCS / "wiring" and "-to-" in path.stem:
            assert ("example code" in description) == bool(page.snippets), url
        assert page.headings == 1, url
        assert len(page.titles) == 1, url
        title = page.titles[0]
        assert title.strip() and title == title.strip() and title not in titles, (url, title)
        titles.add(title)
        data, *other = json.loads("".join(page.schema))
        assert data["@context"] == "https://schema.org" and data["@id"] == url + "#webpage", url
        assert data["isPartOf"]["@id"] == home + "#website", url
        if url == home:
            assert entry.social == page.social and entry.titles == page.titles, url
            site = data["isPartOf"]
            assert site["@type"] == "WebSite" and site["name"] == "Deck2000", url
            assert site["creator"]["@id"] == creator_id and site["url"] == home, url
            for role in ("author", "maintainer", "publisher"):
                assert site[role] == {"@id": creator_id}, url
        else:
            assert len(other) == 1 and other[0]["@type"] == "BreadcrumbList", url
            assert other[0]["@id"] == data["breadcrumb"]["@id"], url
        assert data["name"] == title, url
        assert data["description"] == description, url
        for item in other:
            if item["@type"] == "BreadcrumbList":
                trail = [crumb["item"] for crumb in item["itemListElement"]]
                assert trail[0] == home and trail[-1] == url, url
                assert len(trail) == len(set(trail)), url
        assert data["url"] == url, url
        check_social(page, data)
        if url != impressum:
            check_image(data["primaryImageOfPage"])
            if data.get("mainEntity", {}).get("@type") != "TechArticle":
                assert data["primaryImageOfPage"]["contentUrl"] == data["image"], url
        assert page.robots == (["noindex"] if page.noindex else ["max-image-preview:large"]), url
        if not page.noindex:
            drawings = [link for link in page.downloads if link.endswith(".svg")]
            expected_images = {urljoin(url, src) for src in page.images + drawings}
            assert sitemap[url] == expected_images, (url, sitemap[url] ^ expected_images)
        if url == impressum:
            assert data["@type"] == "AboutPage" and not page.noindex
            privacy = data["hasPart"]
            assert privacy["@type"] == "WebPageElement" and privacy["name"] == "GDPR statement"
            assert privacy["url"] == impressum + "#gdpr" and "gdpr" in page.ids
            assert privacy["citation"] in page.anchors
            person = data["mainEntity"]
            assert person["@type"] == "Person" and person["name"] == "Michael Christen"
            assert person["@id"] == creator_id and person["url"] == impressum
            assert person["sameAs"] and set(person["sameAs"]) <= page.anchors
            assert "https://github.com/Orbiter/Deck2000" in page.anchors
        elif url == workbench:
            check_application(page, path)
            assert page.section == "user_circuits" and page.noindex and url not in urls
            assert data["@type"] == "WebPage" and data["mainEntity"]["@type"] == "WebApplication"
            assert data["mainEntity"]["url"] == url and "user_circuits.html" in page.anchors
        elif url in personal:
            check_application(page, path)
            assert "simulation.html" in page.anchors, url
            assert data["@type"] == "WebPage" and page.section == path.stem
            assert data["mainEntity"]["@type"] == "WebApplication" and data["mainEntity"]["url"] == url
            assert {"gallery", "list", "new-design", "sort-designs"} <= page.ids, url
            assert all(page.scripts["lib/" + script + ".js"] for script in ("workspace/vfs", "design-store", "designs")), url
            if page.section == "user_models":
                assert {"picker", "model-workspace", "detail", "row"} <= page.ids and page.scripts["lib/library.js"], url
            else:
                assert {"bench", "circuit-board", "electronics", "checks", "links", "show-clips",
                        "simulate", "sim-run", "sim-trigger", "sim-serial", "sim-serial-input", "sim-serial-send", "sim-break",
                        "sim-opt", "sim-opt-run", "sim-tolerance", "sim-tolerance-run", "sim-study", "sim-study-body", "sim-debug", "sim-debug-start", "sim-debug-code", "sim-electrical", "sim-electrical-apply", "sim-collisions", "sim-rigid", "sim-rigid-apply", "sim-imu-progress", "sim-mobile", "sim-clear-mobile", "sim-power", "sim-power-total", "sim-power-body", "sim-power-warning", "sim-clear-power",
                        "sim-probe", "sim-displays", "sim-leads", "sim-save", "sim-restore",
                        "sim-components", "sim-bindings", "sim-apply-joint", "sim-model-scene", "sim-inputs",
                        "sim-servos", "sim-four", "sim-imu", "sim-rates", "sim-bus", "sim-failure", "sim-support",
                        "sim-duo", "sim-cycles", "sim-scale", "sim-roll", "sim-phase", "sim-calibration", "sim-reason",
                        "sim-mechanics", "sim-leg-side", "sim-floor", "leg-stage", "leg-joints", "leg-angle",
                        "leg-explode", "wb-scenes", "leg-projection", "leg-force", "sim-robot", "sim-control",
                        "sim-suspension", "sim-gait", "robot-clearance", "sim-push-left", "sim-push-right", "sim-export-trace",
                        "robot-roll", "robot-left", "robot-right", "sim-raw", "sim-source", "sim-copy-source"} <= page.ids, url
        elif path.name == "controller-programming.html":
            article = data["mainEntity"]
            assert article["@type"] == "TechArticle" and article["learningResourceType"] == "Programming manual"
            assert article["author"]["@id"] == creator_id and page.section == "wiring"
            esp, nano, *procedures = article["hasPart"]
            assert len(article["about"]) == len(procedures) > 0
            instructions = []
            def check_steps(slug, procedure):
                assert procedure["step"]
                for position, step in enumerate(procedure["step"], 1):
                    target = slug + "-step-" + str(position)
                    assert step["position"] == position and step["url"] == url + "#" + target and target in page.ids
                    instructions.append(step["text"])

            for slug, topic, count in (("esp-flashing", esp, 5), ("nano-flashing", nano, 1)):
                assert topic["@type"] == "HowTo" and topic["url"] == url + "#" + slug and slug in page.ids
                targets = {item["@id"] for item in topic["about"]}
                assert len(targets) == count and targets <= {board["@id"] for board in article["about"]}
                if topic is nano:
                    assert "arduino-a000005-nano-v3-atmega328p" in next(iter(targets))
                check_steps(slug, topic)
            for board, procedure in zip(article["about"], procedures):
                references.add(board["@id"])
                slug = Path(board["url"]).stem
                assert procedure["url"] == url + "#" + slug and slug in page.ids
                assert procedure["@type"] == "HowTo" and procedure["about"]["@id"] == board["@id"]
                assert "pinouts/" + slug + ".html" in page.anchors and "#" + slug in page.anchors
                check_steps(slug, procedure)
            assert instructions == ["".join(text) for text in page.step_text]
        elif path.parent == DOCS or data["@type"] == "CollectionPage":
            assert data["@type"] == "CollectionPage", url
            listing = data["mainEntity"]
            assert listing["@type"] == "ItemList", url
            members = listing["itemListElement"]
            assert all(m["@type"] == "ListItem" and m["position"] == i for i, m in enumerate(members, 1)), url
            minimum = 1 if path.name == "pinouts.html" else 2
            assert len(members) == listing["numberOfItems"] >= minimum, url
            targets = [item["url"] for item in members]
            assert len(set(targets)) == len(targets), url
            assert set(targets) <= {urljoin(url, link) for link in page.links}, url
            for target in targets:
                memberships.setdefault(target, set()).add(data["@id"])
        elif path.parent == DOCS / "pinouts":
            article = data["mainEntity"]
            assert article["@type"] == "TechArticle" and article["learningResourceType"] == "Pinout", url
            assert article["author"]["@id"] == creator_id and page.section == "electronics", url
            board, = article["about"]
            references.add(board["@id"])
            assert board["url"] == ORIGIN + "/electronics/" + path.name, url
            assert board["url"] in {urljoin(url, link) for link in page.anchors}, url
            sockets = [link for link in page.downloads if link.startswith("data:image/svg+xml;charset=utf-8,")]
            assert len(page.pin_tables) == len(article["hasPart"]) == 2 + len(sockets), url
            for link, rows in zip(sockets, page.pin_tables[2:]):
                root = ET.fromstring(unquote(link.split(",", 1)[1]))
                assert root.tag == "{http://www.w3.org/2000/svg}svg", url
                assert not root.findall(".//{*}a") and not root.findall(".//{*}script"), url
                labels = [node.text for node in root.findall(".//{*}text")]
                assert labels[::2] == [str(i) for i in range(1, len(rows))], url
                assert labels[1::2] == ["".join(row[1]) for row in rows[1:]], url
            for i, table in enumerate(article["hasPart"]):
                assert table["@type"] == "Table" and table["url"] == url + "#pin-table-" + str(i+1), url
                assert table["text"] == "\n".join("\t".join("".join(c) for c in row) for row in page.pin_tables[i]), url
            drawing, = article["image"]
            assert drawing == data["primaryImageOfPage"], url
            assert drawing["contentUrl"] == ORIGIN + "/pinouts/diagrams/" + path.stem + ".svg", url
            assert drawing["contentUrl"] in sitemap[url], url
            assert page.scripts["../lib/pinout-viewer.js"], url
        elif path.parent == DOCS / "wiring" or path.stem.endswith("-build-guide"):
            check_article(page, data)
            references.update(item["@id"] for item in data["mainEntity"]["about"])
        else:
            check_object(page, data)
            subject = data["about"]
            if url == subject["url"]:
                subjects[subject["@id"]] = subject
            references.update(item["@id"] for item in data.get("mentions", []))
            assert subject["name"] and subject["url"] in urls, url
            if path.parent == DOCS / "parts":
                dimensions = subject["name"].rsplit(" · ", 1)[-1]
                assert description.count(dimensions) == 1, url
            if "identifier" in subject:
                assert subject["identifier"] in title, (url, title)
            assert data["image"].endswith("/" + Path(subject["url"]).stem + ".webp"), url
        assert page.noindex == (url in personal or url == workbench or url.endswith("-editor.html")), url
    assert site["creator"] == person
    for url in personal | {home,workbench}:
        assert pages[url].scripts["lib/object-navigation.js"], url
    scripts = pages[home].scripts
    assert scripts["lib/resources.js"] and not any(src.startswith(("lib/workspace/", "lib/simulation/")) for src in scripts)
    for grid in ("deck2000_parts", "construction", "electronics"):
        assert pages[ORIGIN + "/" + grid + ".html"].scripts == scripts, grid
    assert list(scripts).index("lib/model-scene.js") < list(scripts).index("lib/model-playback.js") < list(scripts).index("lib/viewer.js")
    assert not {"lib/navigation.js", "lib/editor-controls.js", "models/previews.js", "lib/wiring.js", "lib/editor.js", "lib/edit-history.js",
                "lib/model-session.js", "lib/model-drafts.js", "lib/model-workspace.js", "lib/model-motion.js",
                "lib/model-dynamics.js", "lib/model-tests.js",
                "lib/board-canvas.js", "lib/axial-resistor.js", "lib/potentiometer.js", "lib/component-generators.js", "lib/component-configurator.js",
                "lib/mounts.js"}.intersection(scripts)
    assert all((deferred or src == "lib/site-header.js") and "/mesh-" not in src
               for src, deferred in scripts.items())
    # This measures the generated payload, independent of server compression
    # and browser caches. Browser timings are collected by check_model_grid.
    assets = [(DOCS / src).read_bytes() for src in scripts]
    compressed = sum(len(gzip.compress(asset, compresslevel=6)) for asset in assets)
    print(f"Grid startup: {len(assets)} external scripts, {sum(map(len, assets)):,} bytes "
          f"({compressed:,} bytes with gzip).")
    assert references <= subjects.keys(), references - subjects.keys()
    for subject in subjects.values():
        model = subject.get("subjectOf", subject)
        if "creator" in model:
            assert model["creator"]["@id"] == creator_id, subject["url"]
        assert {group["@id"] for group in model["isPartOf"]} == memberships[subject["url"]], subject["url"]
    for url, page in pages.items():
        if url.endswith(("-3d.html", "-editor.html")):
            subject = json.loads("".join(page.schema))[0]["about"]
            assert subjects[subject["@id"]] == subject, url
    indexed = {url for url, page in pages.items() if not page.noindex}
    assert set(urls) == indexed, set(urls) ^ indexed
    expected = {Path(url).stem for url in pages if url.endswith("-3d.html")}
    previews = {path.stem + "-3d" for path in (DOCS / "previews").glob("*.webp")}
    assert previews == expected, previews ^ expected
    indexed_images = set().union(*sitemap.values())
    for preview in (DOCS / "previews").glob("*.webp"):
        assert ORIGIN + "/previews/" + preview.name in indexed_images, preview
        assert raster_size(preview) == (1200, 1200), preview

    visited = set()
    # Check the fallback menu and its two private galleries separately.
    # Require every public content page to be
    # reachable from Models via plain anchors without scripts or frames.
    queue = [home, menu]
    errors = set()
    while queue:
        url = queue.pop()
        if url in visited:
            continue
        visited.add(url)
        for link in pages[url].links:
            if not urljoin(url, link).startswith(ORIGIN + "/"):
                continue
            target = urlsplit(urljoin(url, link))
            assert target.path not in ("", "/", "/index.html"), (url, link)
            dest = ORIGIN + target.path
            assert DOCS / target.path.lstrip("/") not in workspace, (url, link)
            if dest in pages:
                assert not re.search(r"(^3d|^edit|connect=)", target.fragment), (url, link)
                if (url != menu or dest in personal) and link in pages[url].anchors:
                    queue.append(dest)
                if (target.fragment and "=" not in target.fragment
                        and target.fragment not in pages[dest].ids):
                    errors.add((url, link))
            elif not (DOCS / target.path.lstrip("/")).is_file():
                errors.add((url, link))
    assert not errors, sorted(errors)[:20]
    assert visited == pages.keys(), pages.keys() - visited
    # Every gallery and featured preview must show the controller view
    # actually offered as the first download on its guide.
    for url, page in pages.items():
        for link, image in page.wiring_cards.items():
            guide = urljoin(url, link)
            assert urljoin(url, image) == urljoin(guide, pages[guide].downloads[0]), (url, link)
    gallery = ORIGIN + "/wiring.html"
    listed = {urljoin(gallery, link) for link in pages[gallery].wiring_cards}
    for url, page in pages.items():
        if "/wiring/" in url and "-to-" in url:
            assert url in listed, url
            article = json.loads("".join(page.schema))[0]["mainEntity"]
            for subject in article["about"]:
                board = subject["url"]
                assert any(urljoin(board, link) == url for link in pages[board].wiring_cards), (board, url)
    drawings = list((DOCS / "wiring/diagrams").glob("*.svg"))
    for svg in drawings:
        assert ORIGIN + "/wiring/diagrams/" + svg.name in indexed_images, svg
        root = ET.parse(svg).getroot()
        assert (root.get("width"), root.get("height")) == ("960", "600"), svg
    for svg in (DOCS / "pinouts/diagrams").glob("*.svg"):
        assert ORIGIN + "/pinouts/diagrams/" + svg.name in indexed_images, svg
        root = ET.parse(svg).getroot()
        assert root.get("viewBox") == "0 0 960 760", svg
        drawings.append(svg)
    print(f"Verified {len(visited)-1} reachable pages, shared navigation, local links, metadata and {len(drawings)} SVG files.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Check generated files without writing")
    mode.add_argument("--refresh-previews", action="store_true",
                      help="Render all images first with Chrome and playwright-core")
    args = parser.parse_args()
    tools = Path(__file__).resolve().parent
    subprocess.run(["node", tools / "check_wiring.cjs"], check=True)
    if args.refresh_previews:
        for flags in ([], ["--objects"]):
            subprocess.run(["node", tools / "render_previews.cjs", *flags], check=True)
    subprocess.run(["node", tools / "generate_pages.cjs", *(["--check"] if args.check else [])], check=True)
    subprocess.run(["node", tools / "check_masses.cjs"], check=True)
    subprocess.run(["node", tools / "check_circuits.cjs"], check=True)
    subprocess.run(["node", tools / "check_deployment.cjs"], check=True)
    subprocess.run(["node", tools / "check_pi_deployment.cjs"], check=True)
    subprocess.run(["node", tools / "check_hardware.cjs"], check=True)
    subprocess.run(["node", tools / "check_pico.cjs"], check=True)
    subprocess.run(["node", tools / "check_firmware_builds.cjs"], check=True)
    subprocess.run(["node", tools / "check_esp_flash.cjs"], check=True)
    subprocess.run(["node", tools / "check_nano_flash.cjs"], check=True)
    subprocess.run(["node", tools / "check_editors.cjs"], check=True)
    subprocess.run(["node", tools / "check_simulation.cjs"], check=True)
    subprocess.run(["node", tools / "check_electrical_transients.cjs"], check=True)
    subprocess.run(["node", tools / "simulation/build_shapes.cjs", "--check"], check=True)
    subprocess.run(["node", tools / "check_physical.cjs"], check=True)
    subprocess.run(["node", tools / "check_rigid.cjs"], check=True)
    subprocess.run(["node", tools / "check_collisions.cjs"], check=True)
    subprocess.run(["node", tools / "check_servos.cjs"], check=True)
    subprocess.run(["node", tools / "check_components.cjs"], check=True)
    subprocess.run(["node", tools / "check_invariants.cjs"], check=True)
    subprocess.run(["node", tools / "check_behaviors.cjs"], check=True)
    subprocess.run(["node", tools / "check_runtimes.cjs"], check=True)
    subprocess.run(["node", tools / "check_debugger.cjs"], check=True)
    subprocess.run(["node", tools / "check_tolerances.cjs"], check=True)
    subprocess.run(["node", tools / "check_optimization.cjs"], check=True)
    subprocess.run(["node", tools / "check_twin.cjs"], check=True)
    subprocess.run(["node", tools / "check_experiments.cjs"], check=True)
    subprocess.run(["node", tools / "check_channels.cjs"], check=True)
    subprocess.run(["node", tools / "check_laboratory.cjs"], check=True)
    subprocess.run(["node", tools / "check_measurements.cjs"], check=True)
    subprocess.run(["node", tools / "check_sensors.cjs"], check=True)
    subprocess.run(["node", tools / "check_drivetrain.cjs"], check=True)
    subprocess.run(["node", tools / "check_esp32.cjs"], check=True)
    subprocess.run(["node", tools / "check_esp8266.cjs"], check=True)
    subprocess.run(["node", tools / "check_coverage.cjs"], check=True)
    subprocess.run(["node", tools / "check_interfaces.cjs"], check=True)
    subprocess.run(["node", tools / "check_power.cjs"], check=True)
    subprocess.run(["node", tools / "check_feedback.cjs"], check=True)
    subprocess.run(["node", tools / "check_mobile.cjs"], check=True)
    subprocess.run(["node", tools / "check_personal_robots.cjs"], check=True)
    subprocess.run(["node", tools / "check_world.cjs"], check=True)
    subprocess.run(["node", tools / "check_study.cjs"], check=True)
    # Keep site verification read-only, including the tracked tools cache.
    sys.dont_write_bytecode = True
    from mechanics import valid_inertia
    tensors = json.loads(subprocess.check_output(
        ["node", tools / "simulation/build_leg.cjs", "--check", "--inertia"]))
    assert tensors and all(map(valid_inertia, tensors)), "Invalid DUO fixture inertia"
    subprocess.run(["node", tools / "check_leg.cjs"], check=True)
    subprocess.run(["node", tools / "check_duo_bench.cjs"], check=True)
    subprocess.run(["node", tools / "check_pinouts.cjs"], check=True)
    check_site()
