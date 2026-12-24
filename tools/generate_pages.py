"""Build the static HTML from the offline catalogs and check every local page."""

import argparse
import json
import subprocess
import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

DOCS = Path(__file__).resolve().parents[1] / "docs"
ORIGIN = "https://" + (DOCS / "CNAME").read_text().strip()


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.links = []
        self.anchors = set()
        self.ids = set()
        self.canonicals = []
        self.refreshes = []
        self.section = None
        self.menu_links = []
        self.descriptions = []
        self.noindex = False
        self.headings = 0
        self.titles = []
        self.og_titles = []
        self.schema = []
        self.capture = None
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        if tag == "header":
            self.section = info.get("data-section")
        if tag == "a" and "href" in info:
            self.anchors.add(info["href"])
            if "data-view" in info:
                self.menu_links.append(info["href"])
        if "id" in info:
            self.ids.add(info["id"])
        if tag == "meta" and info.get("name") == "robots":
            self.noindex = info["content"] == "noindex"
        if tag == "meta" and info.get("http-equiv", "").lower() == "refresh":
            self.refreshes.append(info["content"])
        if tag == "h1":
            self.headings += 1
        if tag == "title" and not self.titles:
            self.capture = self.titles
        if tag == "script" and info.get("type") == "application/ld+json":
            self.capture = self.schema
        if tag == "meta" and info.get("name") == "description":
            self.descriptions.append(info["content"])
        if tag == "meta" and info.get("property") == "og:title":
            self.og_titles.append(info["content"])
        if tag == "meta" and info.get("property") == "og:image":
            self.links.append(info["content"])
        if tag == "link" and info.get("rel") == "canonical":
            self.canonicals.append(info["href"])
        elif tag in ("a", "link") and "href" in info:
            self.links.append(info["href"])
        if "src" in info:
            self.links.append(info["src"])
        if tag == "img":
            assert "alt" in info, info["src"]

    def handle_data(self, data):
        if self.capture is not None:
            self.capture.append(data)

    def handle_endtag(self, tag):
        if tag in ("title", "script"):
            self.capture = None


def check_site():
    urls = [loc.text for loc in ET.parse(DOCS / "sitemap.xml").iterfind(".//{*}loc")]
    assert len(set(urls)) == len(urls)
    assert f"Sitemap: {ORIGIN}/sitemap.xml" in (DOCS / "robots.txt").read_text()
    pages = {}
    titles = set()
    descriptions = set()
    home = ORIGIN + "/models.html"
    menu = ORIGIN + "/lib/menu.html"
    entry = Page(DOCS / "index.html")
    assert entry.refreshes == ["0; url=models.html"]
    assert entry.canonicals == [home] and entry.links == ["models.html"]
    assert home in urls and not entry.noindex
    for path in DOCS.rglob("*.html"):
        if path == DOCS / "index.html":
            continue
        url = ORIGIN + "/" + path.relative_to(DOCS).as_posix()
        assert re.fullmatch(r"/(?:[a-z]+/)?[a-z0-9]+(?:-[a-z0-9]+)*\.html", urlsplit(url).path), url
        page = pages[url] = Page(path)
        assert not page.refreshes, url
        if url == menu:
            assert page.noindex and page.menu_links, url
            assert all(urljoin(url, link) in urls for link in page.menu_links), url
            continue
        assert not page.menu_links, f"Keep the shared menu out of {url}"
        if not url.endswith("-build-guide.html"):
            assert page.section, url
            links = [urljoin(url, link) for link in page.links]
            assert links.count(ORIGIN + "/lib/site-header.js") == 1, url
            assert menu + "#nav-" + page.section in links, url
        assert page.canonicals == [url], url
        assert len(page.descriptions) == 1 and page.descriptions[0].strip(), url
        assert page.descriptions[0] not in descriptions, url
        descriptions.add(page.descriptions[0])
        assert page.headings == 1, url
        assert len(page.titles) == 1 and page.og_titles == page.titles, url
        title = page.titles[0]
        assert title.strip() and title == title.strip() and title not in titles, (url, title)
        titles.add(title)
        data, *other = json.loads("".join(page.schema))
        assert data["name"] == title, url
        for item in other:
            if item["@type"] == "BreadcrumbList":
                trail = [crumb["item"] for crumb in item["itemListElement"]]
                assert trail[0] == home and trail[-1] == url, url
                assert len(trail) == len(set(trail)), url
        assert data["url"] == url, url
        if data["@type"] == "CollectionPage":
            listing = data["mainEntity"]
            members = listing["itemListElement"]
            assert len(members) == listing["numberOfItems"] >= 2, url
            targets = [item["url"] for item in members]
            assert len(set(targets)) == len(targets), url
            assert set(targets) <= {urljoin(url, link) for link in page.links}, url
        if "about" in data:
            subject = data["about"]
            assert subject["name"] and subject["url"] in urls, url
            if "identifier" in subject:
                assert subject["identifier"] in title, (url, title)
            assert data["image"].endswith("/" + Path(subject["url"]).stem + ".webp"), url
        assert page.noindex == url.endswith("-editor.html"), url
    indexed = {url for url, page in pages.items() if not page.noindex}
    assert set(urls) == indexed, set(urls) ^ indexed
    expected = {Path(url).stem for url in pages if url.endswith("-3d.html")}
    previews = {path.stem + "-3d" for path in (DOCS / "previews").glob("*.webp")}
    assert previews == expected, previews ^ expected

    visited = set()
    # Check the fallback's assets too, but require every content page to be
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
            if dest in pages:
                assert not re.search(r"(^3d|^edit|connect=)", target.fragment), (url, link)
                if url != menu and link in pages[url].anchors:
                    queue.append(dest)
                if (target.fragment and "=" not in target.fragment
                        and target.fragment not in pages[dest].ids):
                    errors.add((url, link))
            elif not (DOCS / target.path.lstrip("/")).is_file():
                errors.add((url, link))
    assert not errors, sorted(errors)[:20]
    assert visited == pages.keys(), pages.keys() - visited
    drawings = list((DOCS / "wiring/diagrams").glob("*.svg"))
    for svg in drawings:
        ET.parse(svg)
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
    check_site()
