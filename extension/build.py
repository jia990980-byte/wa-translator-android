"""把浏览器插件打包出来：dist/whatsapp-translator/ 和同名 zip。
翻译代码和手机版、电脑版是同一份，这里只放插件自己的几个文件。"""
import shutil
import subprocess
import zipfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
EXT = ROOT / "app/src/main/assets/ext"
WIN = ROOT / "windows/src"
OUT = HERE / "dist/whatsapp-translator"


def main():
    shutil.rmtree(HERE / "dist", ignore_errors=True)
    OUT.mkdir(parents=True)
    for name in ["manifest.json", "popup.html", "popup.js", "offscreen.html", "calls-shim.js", "sw.js", "rates-ext.js", "fb-ext.js", "fb-bar.css"]:
        shutil.copy(HERE / name, OUT / name)
    for name in ["content.js", "content.css", "page-hook.js", "languages.js", "capture-worklet.js", "calls.js"]:
        shutil.copy(EXT / name, OUT / name)
    for name in ["background.js", "offscreen.js"]:
        shutil.copy(WIN / name, OUT / name)

    # Facebook 收件箱：和电脑版同一份代码
    subprocess.run(["node", str(ROOT / "windows/scripts/prepare.js")], check=True)
    wrap = lambda name, code: f"var {name} = (function () {{ var module = {{}};\n{code}\nreturn module.exports; }})();\n"
    (OUT / "fb-core.js").write_text(wrap("WAT_FB_CORE", (ROOT / "windows/gen/fb.js").read_text(encoding="utf-8")), encoding="utf-8")
    (OUT / "bankrate.js").write_text(wrap("WAT_BANK", (WIN / "bankrate.js").read_text(encoding="utf-8")), encoding="utf-8")
    shutil.copy(WIN / "fb.css", OUT / "fb.css")

    # 通话记录页：和手机版同一个页面，改成电脑上的说法
    html = (EXT / "calls.html").read_text(encoding="utf-8")
    for old, new in [("这台手机", "这台电脑"), ('<script src="calls.js"></script>', '<script src="calls-shim.js"></script>\n<script src="calls.js"></script>')]:
        assert old in html, old
        html = html.replace(old, new)
    (OUT / "calls.html").write_text(html, encoding="utf-8")
    js = (OUT / "calls.js").read_text(encoding="utf-8")
    (OUT / "calls.js").write_text(js.replace("分享全文", "导出全文"), encoding="utf-8")

    icon = Image.open(ROOT / "windows/build/icon.png").convert("RGBA")
    for size in (16, 32, 48, 128):
        icon.resize((size, size), Image.LANCZOS).save(OUT / f"icon{size}.png")

    zip_path = HERE / "dist/whatsapp-translator.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(OUT.iterdir()):
            z.write(f, "whatsapp-translator/" + f.name)
    print(zip_path, zip_path.stat().st_size)


if __name__ == "__main__":
    main()
