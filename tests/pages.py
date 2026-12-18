"""Check the production Pages URL, or simulate its exact subpath with --local."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import copytree
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright

SITE = "https://dearsvincent-ctrl.github.io/Komaflow/"
DOCS = Path(__file__).resolve().parents[1] / "docs"


@contextmanager
def site_url(local):
    if not local:
        yield SITE
        return
    with TemporaryDirectory() as root:
        copytree(DOCS, Path(root) / "Komaflow")
        handler = partial(SimpleHTTPRequestHandler, directory=root)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                yield f"http://127.0.0.1:{server.server_port}/Komaflow/"
            finally:
                server.shutdown()


def check(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
        page = browser.new_page(is_mobile=True, has_touch=True,
                                viewport={"width": 360, "height": 740})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        response = page.goto(url)
        assert response.status == 200, (response.status, url)
        assert response.body() == (DOCS / "index.html").read_bytes(), "Unexpected site version"
        manifest_url = page.locator('link[rel="manifest"]').evaluate("el => el.href")
        manifest = page.evaluate("""async url => {
            const response = await fetch(url);
            if (!response.ok) throw Error("Manifest HTTP " + response.status);
            return response.json();
        }""", manifest_url)
        for field in ("id", "scope", "start_url"):
            assert urljoin(manifest_url, manifest[field]) == url
        assert manifest["display"] == "standalone"
        for size in (192, 512):
            icon = next(i for i in manifest["icons"] if i["sizes"] == f"{size}x{size}")
            dimensions = page.evaluate("""async src => {
                const im = new Image();
                im.src = src;
                await im.decode();
                return [im.naturalWidth, im.naturalHeight];
            }""", urljoin(manifest_url, icon["src"]))
            assert dimensions == [size, size]
        page.locator("#addBlankBtn").tap()
        page.locator("#saveBtn").tap()
        page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Saved')")
        page.reload()
        page.locator(".panel-card").wait_for(timeout=5000)
        assert not errors, errors
        browser.close()
        print("App, manifest scope, icons, save and reload passed at", url)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--local", action="store_true")
    with site_url(parser.parse_args().local) as target:
        check(target)
