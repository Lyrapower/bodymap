"""Exercise downloads with automated touch input, never device evidence."""
import json
import os
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright


def exercise(browser, path, expected):
    cmd = [sys.executable, str(Path(__file__).with_name("phone.py")), path]
    server = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True)
    try:
        url = server.stdout.readline().strip()
        page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True,
                                service_workers="block")
        page.goto(url)
        layers = ["skin", "muscle", "bone"]
        for layer in layers:
            for index in range(10):
                button = page.get_by_text(f"{layer} · Tap to rotate {index+1}/10")
                page.wait_for_function("s=>document.body.innerText.includes(s)||document.body.innerText.includes('INVALID')",
                                       arg=f"{layer} · Tap to rotate {index+1}/10", timeout=120000)
                assert button.is_visible(), page.locator("body").inner_text()[-120:]
                button.dispatch_event("pointerdown", {"pointerType":"touch","isPrimary":True,"button":0})
                page.wait_for_timeout(100)
                assert button.is_visible()
                button.tap()
        with page.expect_download() as download:
            page.locator("a[download]").click()
        data = json.loads(download.value.path().read_text())
        for key, meshes in zip(layers, expected):
            row = data["layers"][key]
            assert row["meshes"] == meshes
            assert row["frames"]["n"] >= 30
            assert row["pointerToSubmission"]["n"] == 10
        print(data["revision"], "automated only, 10 taps per layer")
        page.close()
    finally:
        server.terminate()
        server.wait()


before, after = sys.argv[1:]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
                                args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    exercise(browser, before, [1, 573, 222])
    exercise(browser, after, [1, 1, 1])
    browser.close()
