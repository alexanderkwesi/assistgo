"""Rebuilds assistgo-single-file.html from frontend/ (CSS, JS and logo images inlined).
The existing single file is used as the page template, so run this after editing frontend/."""
import base64, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
fe, out = root / "frontend", root / "assistgo-single-file.html"
page = out.read_text(encoding="utf-8")

def data_uri(name):
    return "data:image/webp;base64," + base64.b64encode((fe / "assets" / name).read_bytes()).decode()

css = (fe / "css" / "styles.css").read_text(encoding="utf-8").rstrip("\n")
order = ["config", "core", "views", "actions", "auth", "plans-admin", "team"]
js = "".join((fe / "js" / f"{n}.js").read_text(encoding="utf-8").rstrip("\n") + "\n" for n in order) + "boot();\n"
line = f"const IMG_F='{data_uri('logo-full.webp')}',IMG_M='{data_uri('logo-mark.webp')}';"
js, n = re.subn(r"^const IMG_F=.*$", lambda m: line, js, flags=re.M)
assert n == 1, "could not find the IMG_F line in js/auth.js"

c0, c1 = page.index("<style>\n") + 8, page.index("</style>")
j0, j1 = page.rindex("<script>\n") + 9, page.index("</script></body>")
out.write_text(page[:c0] + css + "\n" + page[c1:j0] + js + page[j1:], encoding="utf-8")
print(f"wrote {out.name} ({out.stat().st_size // 1024} KB)")
