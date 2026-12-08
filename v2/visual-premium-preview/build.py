#!/usr/bin/env python3
"""Generate one offline HTML file from the real V2 shell and local fixtures."""
import argparse
import base64
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
V2 = HERE.parent


def replace_once(text, pattern, replacement):
    result, count = re.subn(pattern, lambda match: replacement(match), text)
    if count != 1:
        raise ValueError(f"Expected one match, got {count}: {pattern}")
    return result


def script(source):
    return "<script>" + source.replace("</script", r"<\/script") + "</script>"


def build():
    html = (V2 / "index.html").read_text()
    banner_css = (V2 / "banner-home.css").read_text()
    banner_js = (V2 / "banner-home.js").read_text()
    assets = {
        path.name: "data:image/webp;base64," + base64.b64encode(path.read_bytes()).decode()
        for path in sorted((V2 / "assets").glob("*.webp"))
    }

    html = html.replace('<head>', '<head><meta name="robots" content="noindex,nofollow">'
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
        'script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; '
        'connect-src \'none\'; base-uri \'none\'; form-action \'none\'">', 1)
    html = replace_once(html, r'<link rel="stylesheet" href="\./banner-home\.css\?v=\d+">', lambda _: '<style>' + banner_css + '</style>')
    banner_js = replace_once(banner_js,
        r"  const ownScript=.*?;\n  const base=.*?;",
        lambda _: "  const offlineAssets=" + json.dumps({k: v for k, v in assets.items() if k.startswith("banner-")}) + ";")
    banner_js = replace_once(banner_js, r"new URL\(cfg.file,base\).href", lambda _: "offlineAssets[cfg.file]")
    html = replace_once(html, r'<script defer src="\./banner-home\.js\?v=\d+"></script>', lambda _: script(banner_js))
    html = replace_once(html, r'<script src="\./content-validation\.js"></script>',
        lambda _: script((V2 / "content-validation.js").read_text()))
    html = replace_once(html, r'<script src="https://cdn\.jsdelivr\.net/[^"]+"></script>',
        lambda _: script((HERE / "demo-data.js").read_text()))
    html = replace_once(html,
        r"const URL='[^']+'; const KEY='[^']+';",
        lambda _: "const URL='https://offline.invalid'; const KEY='local-demo';")
    for filename, url in assets.items():
        html = html.replace("./assets/" + filename, url)
    def refinements(match):
        sections = re.split(r'/\* Proposta ([a-z-]+) \*/', match[1])[1:]
        if not sections:
            raise ValueError("No proposal sections found")
        return "".join(f'<style data-refinement="{key}">{css}</style>' for key, css in zip(sections[::2], sections[1::2]))

    if 'id="visual-premium-refinement"' in html:
        html = replace_once(html, r'(?s)<style id="visual-premium-refinement">(.*?)</style>', refinements)
    directions = (HERE / "directions.css").read_text()
    html = replace_once(html, r'</head>', lambda _: '<style id="visual-directions">' + directions + '</style></head>')
    html = replace_once(html, r'</body></html>',
        lambda _: (HERE / "controls.html").read_text() + "</body></html>")
    if re.search(r"sb_publishable_|\.supabase\.co|<script\b[^>]+src=", html):
        raise ValueError("Unexpected external service or credential in offline file")
    return html


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(build(), encoding="utf-8")
