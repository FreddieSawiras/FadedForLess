"""Exercise the real component and decode its local output with synthetic footage."""
import base64
from pathlib import Path
import subprocess
import tempfile
import wave
import re

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

ff = imageio_ffmpeg.get_ffmpeg_exe()
def run(*args):
    return subprocess.check_output([ff, "-v", "error", *map(str,args)])

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    base = Path(tmp)
    browser = pw.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width":375,"height":812})
    page.set_default_timeout(90000)
    page.on("pageerror", lambda e: print("JS error",e,flush=True))
    page.on("console", lambda m: print(m.text[:300],flush=True))
    page.route("https://reel.test/",lambda route: route.fulfill(content_type="text/html",body='<!doctype html><div id="reel"></div>'))
    page.goto("https://reel.test/")
    page.add_style_tag(content=Path("reel.css").read_text())
    logo = "data:image/png;base64,"+base64.b64encode(Path("assets/logo.png").read_bytes()).decode()
    script = Path("reel.js").read_text().replace("export default function mount", "function mount")
    page.add_script_tag(content=script)
    page.evaluate("logo=>{mount({parentElement:document,data:{logo}})}",logo)
    for name,color in [("before","red"),("after","blue")]:
        clip = base/(name+".mp4")
        run("-f","lavfi","-i",f"color={color}:s=360x640:r=30:d=1.2","-c:v","libx264","-pix_fmt","yuv420p",clip)
        page.locator("#"+name).set_input_files(clip)
        page.wait_for_function("()=>!document.querySelector('#settings').disabled")
        print(page.locator("#status").inner_text())
    with wave.open(str(base/"click.wav"),"wb") as w:
        w.setparams((1,2,48000,0,"NONE",""))
        w.writeframes(bytes(48000*3)+b"\x00\x60"*240+bytes(48000*8))
    page.locator("#song").set_input_files(base/"click.wav")
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert page.locator("#mix").is_visible()
    overflow=page.evaluate("""()=>[document.documentElement.scrollWidth,innerWidth,...Array.from(document.querySelectorAll('*')).filter(el=>el.getBoundingClientRect().right>innerWidth+1).map(el=>[el.tagName,el.id,el.className,el.getBoundingClientRect().right])]""")
    print(overflow)
    page.locator("#align").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert 'unchanged' in page.locator("#status").inner_text()
    for look in range(4):
        page.locator(f'[data-look="{look}"]').click()
        page.wait_for_timeout(140)
        page.locator("#play").click()
    page.locator('[data-look="2"]').click()
    page.wait_for_timeout(150)
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    print(page.locator("#status").inner_text(),flush=True)
    assert page.locator("#download").is_visible()
    with page.expect_download() as task:
        page.locator("#download").click()
    path=base/task.value.suggested_filename
    task.value.save_as(path)
    print(path.name,path.stat().st_size)
    def pixel(t):
        return run("-i",path,"-ss",t,"-frames:v","1","-vf","scale=1:1","-pix_fmt","rgb24","-f","rawvideo","-")
    first,second,logo_frame=pixel(.4),pixel(1.85),pixel(3.35)
    print(first,second,logo_frame)
    assert first[0]>160 and second[2]>160 and min(logo_frame)>5
    pcm=run("-i",path,"-map","0:a","-ac","1","-ar","48000","-f","s16le","-")
    assert len(pcm)>3.6*96000 and max(pcm)>0
    # Inspect native timestamps before any constant-rate conversion.
    frames=subprocess.run([ff,"-hide_banner","-i",str(path),"-map","0:v","-vf","scale=1:1,format=rgb24,showinfo",
        "-fps_mode","passthrough","-f","rawvideo","-"],capture_output=True,check=True)
    stamps=[float(s) for s in re.findall(rb'pts_time:\s*([0-9.eE+-]+)',frames.stderr)]
    assert len(stamps)==len(frames.stdout)//3 and len(stamps)>50
    assert all(a<b for a,b in zip(stamps,stamps[1:]))
    reveal=next(t for j,t in enumerate(stamps) if frames.stdout[j*3+2]>frames.stdout[j*3])
    samples=memoryview(pcm).cast("h")
    hit=next(i for i,v in enumerate(samples) if abs(v)>3000)/48000
    print("Reveal at",reveal,"s, audio hit at",hit,"s")
    assert abs(hit-1.2)<.15 and abs(reveal-hit)<.15
    page.locator("#remove").click()
    page.select_option("#quality","720")
    page.locator("#export").click()
    page.locator("#cancel").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert not page.locator("#download").is_visible()
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    print(page.locator("#status").inner_text())
    assert "Frame-by-frame" in page.locator("#status").inner_text()
    with page.expect_download() as silent:
        page.locator("#download").click()
    silent_path=base/"silent.mp4"
    silent.value.save_as(silent_path)
    decoded=run("-i",silent_path,"-vf","scale=1:1","-fps_mode","passthrough","-pix_fmt","rgb24","-f","rawvideo","-")
    assert len(decoded)==120*3, len(decoded)
    assert overflow[0]<=overflow[1]
    print("Passed reel rendering, audio decode, logo, transitions and cancellation.")
    browser.close()
