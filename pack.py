"""Builds qrca.py and dist/qrca-VERSION-any.py: the plugin with its page packed inside. `npm run build` runs this after Vite."""
import base64, glob, gzip, pathlib, re
here = pathlib.Path(__file__).parent
version = (here / "VERSION").read_text().strip()
js = pathlib.Path(glob.glob(str(here / "build/assets/*.js"))[0]).read_text().replace("</script", "<\\/script")
css = pathlib.Path(glob.glob(str(here / "build/assets/*.css"))[0]).read_text()
mods = here / "node_modules"
b64 = lambda b: base64.b64encode(b).decode()
packs = {f"font-{s}": (mods / f"@fontsource/fredoka/files/fredoka-{s}-600-normal.woff").read_bytes() for s in ("latin", "latin-ext")}
page = ('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Qrca</title>'
        f"<style>{css}</style></head><body><div id=\"app\"></div>"
        + "".join(f'<script type="text/plain" id="{k}">{b64(v)}</script>' for k, v in packs.items())
        + f'<script type="module">{js}</script></body></html>')
if len(page) > 1_000_000:
    raise SystemExit("The page is too big for WebView2 on Windows, which takes 2 MB at two bytes a character.")
(here / "build/page.html").write_text(page)
reader = b64(gzip.compress((mods / "zxing-wasm/dist/reader/zxing_reader.wasm").read_bytes(), 9, mtime=0))
(here / "build/reader.txt").write_text(reader)
mark = re.search(r"'(M[^']+)'", (here / "src/mark.ts").read_text())[1]
packed = b64(gzip.compress(page.encode(), 9, mtime=0))
wrap = lambda s: "\n".join(s[i:i + 160] for i in range(0, len(s), 160))
notices = "".join(f"# {line}".rstrip() + "\n" for line in (here / "THIRD-PARTY-NOTICES.md").read_text().splitlines())
out = (here / "plugin.py").read_text().replace("__VERSION__", version).replace("__MARK__", mark).replace("__PAGE__", wrap(packed)).replace("__READER__", wrap(reader)).replace("__NOTICES__\n", notices)
(here / "dist").mkdir(exist_ok=True)
for name in ("qrca.py", f"dist/qrca-{version}-any.py"):  # the same file: to install by hand, and to publish
    (here / name).write_text(out)
compile(out, "qrca.py", "exec")
print(f"qrca.py {version}: {len(out) / 1e6:.2f} MB, page {len(page) / 1e6:.2f} MB")
