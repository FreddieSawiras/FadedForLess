"""Exercise the real component and decode its local output with synthetic footage."""
import base64
from pathlib import Path
import subprocess
import tempfile
import wave
import re
import sys
from urllib.parse import urlparse
from starlette.applications import Starlette
from starlette.testclient import TestClient
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ffl_performance import routes

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

ff = imageio_ffmpeg.get_ffmpeg_exe()
def run(*args):
    return subprocess.check_output([ff, "-v", "error", *map(str,args)])

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    base = Path(tmp)
    browser = pw.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required",
                             "--use-gl=angle","--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width":375,"height":812})
    page.set_default_timeout(90000)
    page.on("pageerror", lambda e: print("JS error",e,flush=True))
    page.on("console", lambda m: print(m.text[:300],flush=True))
    page.route("https://reel.test/",lambda route: route.fulfill(content_type="text/html",body='<!doctype html><div id="reel"></div>'))
    client = TestClient(Starlette(routes=routes))
    assert client.get("/ffl-vision/v1/app.py").status_code == 404
    downloads=[]
    def assets(route):
        request=route.request
        assert request.method=="GET" and not request.post_data
        url=urlparse(request.url)
        assert url.netloc=="reel.test" and url.path.startswith("/ffl-vision/v1/")
        response=client.get(url.path)
        print("Local asset",url.path,response.status_code)
        downloads.append(url.path)
        route.fulfill(status=response.status_code,content_type=response.headers.get("content-type"),body=response.content)
    page.route("https://reel.test/ffl-vision/**",assets)
    page.goto("https://reel.test/")
    page.add_style_tag(content=Path("reel.css").read_text())
    logo = "data:image/png;base64,"+base64.b64encode(Path("assets/logo.png").read_bytes()).decode()
    script = Path("reel.js").read_text().replace("export default function mount", "function mount")
    script=script.replace(" return disposeEdit;\n}", " window.probe={motion,cut,end,editAudio,clipTime,overlap}; return disposeEdit;\n}")
    page.add_script_tag(content=script)
    # Use a synthetic track with known pulses so CI never needs private audio.
    page.evaluate("""async logo=>{
      const raw=new Uint8Array(44+21*8000);
      const header=new DataView(raw.buffer);
      const tag=(offset,text)=>raw.set(new TextEncoder().encode(text),offset);
      const u32=(offset,n)=>header.setUint32(offset,n,true);
      tag(0,'RIFF');u32(4,raw.length-8);tag(8,'WAVEfmt ');u32(16,16);
      u32(20,65537);u32(24,8000);u32(28,8000);u32(32,524289);tag(36,'data');u32(40,raw.length-44);
      raw.fill(128,44);
      for(const t of [1.5,385/30,19.5]){
        const at=44+Math.round(t*8000);
        for(let i=0;i<400;i++)raw[at+i]=128+Math.round(90*Math.sin(i*.4));
      }
      const blackTrack=btoa(Array.from(raw,x=>String.fromCharCode(x)).join(''));
      raw.fill(128,44);
      for(const t of [4/30,3.4,5.7,196/30]){
        const at=44+Math.round(t*8000);
        for(let i=0;i<300;i++)raw[at+i]=128+Math.round(90*Math.sin(i*.4));
      }
      const flipTrack=btoa(Array.from(raw,x=>String.fromCharCode(x)).join(''));
      mount({parentElement:document,data:{logo,blackTrack,flipTrack}});
    }""",logo)
    page.get_by_role("button",name="Flip Transition").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert page.locator("#song").is_hidden() and page.locator("#quality").is_hidden()
    assert page.locator("#export").is_disabled()
    for name,color in [("before","red"),("after","blue")]:
        path=base/f"flip-{name}.mp4"
        run("-f","lavfi","-i",f"color={color}:s=180x320:r=30:d=2",
            "-vf","drawbox=x=0:y=0:w=90:h=160:color=lime:t=fill","-c:v","libx264","-pix_fmt","yuv420p",path)
        assert not page.locator("#"+name).evaluate("v=>v.multiple")
        page.locator("#"+name).set_input_files(path)
        page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert page.locator("#export").is_enabled()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.locator("#preview").click()
    page.wait_for_function("()=>+document.querySelector('#position').value>0.4",timeout=6000)
    page.locator("#play").click()
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    print("Flip Transition",page.locator("#status").inner_text(),flush=True)
    assert "Frame-by-frame" in page.locator("#status").inner_text()
    with page.expect_download() as flip_export:
        page.locator("#download").click()
    flip_file=base/"flip.mp4"
    flip_export.value.save_as(flip_file)
    # A green upper-left corner distinguishes a 180-degree turn from a vertical reflection.
    pixels=run("-i",flip_file,"-vf","format=rgb24,scale=2:2:flags=neighbor,format=rgb24","-fps_mode","passthrough","-f","rawvideo","-")
    assert len(pixels)==228*12,len(pixels)
    changes=[4,8,12,19,23,27,32,35,40,43,46,50,54,58,62,65,69,73,78,81,88,94,102,109,118,128,141,154,171,188,196]
    for f in range(228):
        side=sum(c<=f for c in changes)%2
        green=3 if 171<=f<188 else 2 if f>=196 else 0
        for q in range(4):
            offset=f*12+3*q
            color=pixels[offset:offset+3]
            assert color[1 if q==green else 2*side]>155,(f,q,color)
    pcm=run("-i",flip_file,"-map","0:a","-ac","1","-ar","8000","-f","u8","-")
    for t in [4/30,3.4,5.7,196/30]:
        i=round(t*8000)
        hit=next(j for j in range(i-500,i+500) if abs(pcm[j]-128)>28)
        assert abs(hit-i)<8000/30,(t,hit/8000)
    print("Verified 228 frames, 31 switches, both orientations and four audio markers.",flush=True)
    page.locator("#newEdit summary").click()
    page.locator("#resetReel").click()
    assert page.locator("#before").evaluate("v=>v.multiple")
    assert page.locator("#song").is_visible()

    page.get_by_role("button",name="Black Transition").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert page.locator("#before").is_hidden() and page.locator("#export").is_disabled()
    assert "Add an After" in page.locator("#status").inner_text()
    after_only=base/"full-after.mp4"
    run("-f","lavfi","-i","color=blue:s=180x320:r=30:d=7","-f","lavfi","-i","color=lime:s=180x320:r=30:d=7",
        "-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0","-c:v","libx264","-pix_fmt","yuv420p",after_only)
    page.locator("#after").set_input_files(after_only)
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert "Audio synced" in page.locator("#status").inner_text()
    assert page.locator("#export").is_enabled()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.select_option("#quality","720")
    page.locator("#play").click()
    for moment,blue in [(.25,True),(1.35,False),(2.35,True)]:
        page.wait_for_function("t=>+document.querySelector('#position').value>=t",arg=moment,timeout=6000)
        assert page.evaluate("document.querySelector('#frame').getContext('2d').getImageData(50,50,1,1).data[2]>150")==blue
    page.locator("#play").click()
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    print("Black Transition",page.locator("#status").inner_text(),flush=True)
    assert "Frame-by-frame" in page.locator("#status").inner_text()
    with page.expect_download() as black_export:
        page.locator("#download").click()
    black_file=base/"black.mp4"
    black_export.value.save_as(black_file)
    rgb=run("-i",black_file,"-vf","crop=32:32,scale=1:1","-fps_mode","passthrough","-pix_fmt","rgb24","-f","rawvideo","-")
    assert len(rgb)==609*3
    gaps=[(31,61),(93,123),(154,187),(220,253),(289,319),(352,385)]
    dark=[max(rgb[3*f:3*f+3])<30 for f in range(609)]
    print("Black boundaries",[f for f in range(1,609) if dark[f]!=dark[f-1]],flush=True)
    for f in range(609):
        pixel=rgb[3*f:3*f+3]
        assert (max(pixel)<30)==any(a<=f<b for a,b in gaps),(f,pixel)
    assert rgb[2]>180 and rgb[-2]>180
    pcm=run("-i",black_file,"-map","0:a","-ac","1","-ar","8000","-f","u8","-")
    for t in [1.5,385/30,19.5]:
        i=round(t*8000)
        hit=next(j for j in range(i-1000,i+1000) if abs(pcm[j]-128)>28)
        assert abs(hit-i)<400,(t,hit/8000)
    page.locator('[data-look="0"]').click()
    assert page.locator("#before").is_visible() and page.locator("#export").is_disabled()
    page.locator("#newEdit summary").click()
    page.locator("#resetReel").click()
    print("Verified 609 frames, six gaps, full After and three audio markers.",flush=True)

    assert page.locator("#newEdit").is_hidden()
    page.evaluate("()=>{window.hostCleanup=document.querySelector('#reel').dispose}")
    assert page.locator("[data-look]").evaluate_all("buttons => buttons.map(b => +b.dataset.look).sort((a,b)=>a-b)")==list(range(11))
    assert not page.locator(".recipes, #referenceBatch, #referenceBox").count()
    # Reproduce two before shots followed by seven after shots.
    # Sample the real preview separately from the frame-by-frame MP4.
    colors=["red","lime","blue","yellow","cyan","magenta","red","lime","blue"]
    files=[]
    for j,color in enumerate(colors):
        src=base/f"angle-{j}.mp4"
        run("-f","lavfi","-i",f"color={color}:s=180x320:r=30:d=1.2","-c:v","libx264","-pix_fmt","yuv420p",src)
        files.append(src)
    for side,items in [("before",files[:2]),("after",files[2:])]:
        page.locator("#"+side).set_input_files(items)
        page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    page.select_option("#quality","720")
    page.locator("#play").click()
    page.wait_for_function("()=>document.querySelector('#play').textContent==='Pause'")
    samples=page.evaluate("""async()=>{
      const canvas=document.querySelector('#frame'), ctx=canvas.getContext('2d');
      const samples=[];
      while(document.querySelector('#play').textContent==='Pause'){
        await new Promise(requestAnimationFrame);
        const t=+document.querySelector('#position').value;
        if(t>.04 && t<probe.end()-.25){
          samples.push([t,...ctx.getImageData(270,480,1,1).data.slice(0,3)]);
        }
      }
      return samples;
    }""")
    order=[4,2,1,6,3,5,4,2,1]
    def color_code(rgb):
        return sum(bit for bit,v in zip([4,2,1],rgb) if v>128)
    def sequence(samples):
        return [v for j,v in enumerate(samples) if not j or samples[j-1]!=v]
    cut,end=page.evaluate("()=>[probe.cut(),probe.end()]")
    assert all(max(s[1:])>60 for s in samples)
    preview=[color_code(s[1:]) for s in samples if abs(s[0]-cut)>.2]
    print("Nine-shot preview",len(samples),"samples",preview.count(0),"black",sequence(preview)[:30])
    assert sequence(preview)==order
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    with page.expect_download() as montage:
        page.locator("#download").click()
    output=base/"nine.mp4"
    montage.value.save_as(output)
    rgb=run("-i",output,"-vf","crop=32:32,scale=1:1","-fps_mode","passthrough","-pix_fmt","rgb24","-f","rawvideo","-")
    # Exclude the intentional quarter-second fade into the logo, as in preview.
    pixels=[rgb[j:j+3] for j in range(0,round((end-.25)*30)*3,3)]
    assert all(max(pixel)>60 for pixel in pixels)
    frames=[color_code(pixel) for j,pixel in enumerate(pixels) if abs(j/30-cut)>.2]
    print("Nine-shot export",len(frames),"frames",frames.count(0),"black",sequence(frames)[:30])
    assert sequence(frames)==order
    page.locator("#newEdit summary").click()
    page.locator("#resetReel").click()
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
    page.get_by_text("Trim & frame",exact=True).click()
    page.locator("#align").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert 'unchanged' in page.locator("#status").inner_text()
    page.get_by_text("Trim & frame",exact=True).click()
    page.locator("#director").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    page.evaluate("""()=>{
      const {motion,cut,end,overlap}=probe;
      if(motion(0,0).rate>=.7||motion(0,cut()).rate<1.2)throw Error("velocity ramp missing");
      if(!motion(1,cut()-.01).active||!motion(0,cut()+.01).active)throw Error("no overlap");
      for(const i of [0,1]){
        let last=0;
        for(let t=0;t<=end()+.1;t+=.01){
          const {position}=motion(i,t);
          if(position<last-.0001||position>1.201)throw Error("invalid source time");
          last=position;
        }
        if(last<1.19)throw Error("trim lost");
      }
    }""")
    page.get_by_text("Classic transitions & timing",exact=True).click()
    for look in range(8):
        page.locator(f'[data-look="{look}"]').click()
        page.wait_for_timeout(140)
        page.locator("#play").click()
    page.get_by_text("Classic transitions & timing",exact=True).click()
    page.locator('[data-look="0"]').click()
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
    # Compare the three processors on non-musical synthetic test impulses.
    with wave.open(str(base/"input.wav"),"wb") as w:
        w.setparams((1,2,48000,0,"NONE",""))
        w.writeframes((b"\x00\x48"*48+bytes(9504))*50)
    page.locator("#song").set_input_files(base/"input.wav")
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    page.evaluate("""()=>{
      const fx=document.querySelector('#fx');
      fx.value='clean';
      const raw=probe.editAudio().getChannelData(0);
      for(const mode of ['tape','rise','room']){
        fx.value=mode;
        const wet=probe.editAudio().getChannelData(0);
        if(!wet.every(Number.isFinite)||wet.length!==raw.length)throw Error("bad mix");
        if(!wet.some((v,i)=>Math.abs(v-raw[i])>.01))throw Error(mode+" inactive");
        if(wet[0]!==raw[0]||wet.at(-1)!==raw.at(-1))throw Error("unwanted offset");
      }
    }""")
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
    # Both inputs append on later picks. Exercise ordering, per-shot trims,
    # selective removal and real decoded frames on both sides of the reveal.
    def clear_sequence():
        while page.locator("[data-remove]").count():
            page.locator("[data-remove]").first.click()
        assert page.locator("#export").is_disabled()
    def add(side, files):
        page.locator("#"+side).set_input_files(files)
        page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    # Cancel retains the export. A confirmed reset releases the object URLs
    # and restores a clean edit without changing the host.
    href=page.locator("#download").get_attribute("href")
    page.locator("#newEdit summary").click()
    page.locator("#keepEditing").click()
    assert page.locator("#download").get_attribute("href")==href
    def reset_and_reload_clips():
        page.locator("#newEdit summary").click()
        page.locator("#resetReel").click()
        assert page.locator("#newEdit").is_hidden()
        assert page.locator("#download").is_hidden()
        assert page.locator("#download").get_attribute("href") is None
        assert not page.locator("[data-remove]").count()
        assert page.locator("#play").is_disabled() and page.locator("#export").is_disabled()
        assert page.locator("#mix").is_hidden()
        assert page.evaluate("probe.end()===0 && document.querySelector('#reel').dispose===hostCleanup")
        for side in ["before","after"]:
            add(side,base/(side+".mp4"))
        assert page.locator("#export").is_enabled()
        assert page.locator('[data-look="0"]').get_attribute("aria-pressed")=="true"
    reset_and_reload_clips()
    assert silent_path.stat().st_size>0
    add("song",base/"input.wav")
    reset_and_reload_clips()
    page.evaluate("hostCleanup()")
    assert page.evaluate("!document.querySelector('#reel').dispose")
    page.evaluate("logo=>{mount({parentElement:document,data:{logo}})}",logo)
    assert page.locator("#newEdit").is_hidden()
    for color in ["lime","yellow"]:
        run("-f","lavfi","-i",f"color={color}:s=360x640:r=30:d=1.2","-c:v","libx264","-pix_fmt","yuv420p",base/(color+".mp4"))
    add("before",[base/"before.mp4",base/"lime.mp4"])
    assert page.locator("#export").is_disabled()
    page.get_by_role("button",name="Move Before 2 earlier").click()
    add("after",[base/"after.mp4",base/"lime.mp4"])
    add("after",base/"yellow.mp4")
    page.get_by_role("button",name="Remove After 2").click()
    assert page.locator(".jump span").all_text_contents()==["lime.mp4","before.mp4","after.mp4","yellow.mp4"]
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.evaluate("""()=>{
      const len=document.querySelector('#len2');len.value=.8;len.dispatchEvent(new Event('input'));
      if(Math.abs(probe.cut()-2)>.001||Math.abs(probe.end()-4.4)>.001)throw Error("incorrect clip offsets")
    }""")
    add("song",base/"input.wav")
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    print("Multi-clip",page.locator("#status").inner_text())
    assert page.locator("#download").is_visible()
    with page.expect_download() as multi:
        page.locator("#download").click()
    path=base/multi.value.suggested_filename
    multi.value.save_as(path)
    green,red,blue,yellow,outro=[pixel(t) for t in (.32,1.37,2.61,3.85,5.43)]
    print("Sequence colors",green,red,blue,yellow,outro)
    assert green[1]>200 and green[0]<40 and red[0]>200 and red[1]<40
    assert blue[2]>200 and yellow[0]>200 and yellow[1]>200 and yellow[2]<40
    assert min(outro)>5 and max(outro)<100
    assert len(run("-i",path,"-map","0:a","-ac","1","-ar","48000","-f","s16le","-"))>=5.8*96000
    page.locator("#remove").click()
    clear_sequence()
    # Only the late window of the after clip matches the before frame.
    pattern="drawgrid=w=48:h=72:t=5:c=white"
    for name,seconds in [("before",1.2),("after",3.6)]:
        src=base/(name+"-grid.mp4")
        vf=pattern if name=="before" else pattern+":enable='gte(t,2)'"
        run("-f","lavfi","-i",f"color=black:s=360x640:r=30:d={seconds}","-vf",vf,"-c:v","libx264","-pix_fmt","yuv420p",src)
        page.locator("#"+name).set_input_files(src)
        page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    page.evaluate("""()=>{
      const len=document.querySelector('#len1');len.value=1.2;len.dispatchEvent(new Event('input'));
    }""")
    page.locator("#director").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    print("Auto Cut",page.locator("#status").inner_text())
    assert float(page.locator("#in1").input_value())>1.5
    page.locator("#undoCut").click()
    assert float(page.locator("#in1").input_value())==0
    assert not downloads
    # Without a head, keep the effect selected and show the positioning guides.
    def spin_preview():
        page.locator('[data-look="8"]').click()
        page.wait_for_function("()=>!document.querySelector('#settings').disabled")
        print("Mask result",page.locator("#status").inner_text(),page.locator("#styleHint").inner_text())
    spin_preview()
    assert page.locator('[data-look="8"]').get_attribute("aria-pressed")=="true"
    assert page.locator("#guide0").is_visible() and page.locator("#guide1").is_visible()
    assert "oval cutout" in page.locator("#styleHint").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    warmed_downloads=len(downloads)
    assert any(url.endswith("selfie.tflite") for url in downloads)
    page.locator("#guide0").click(position={"x":55,"y":70})
    page.locator("#guide1").press("ArrowLeft")
    page.locator("#radius0").press("ArrowRight")
    assert page.locator("#radius0").input_value()=="52"
    page.locator("#reset0").click()
    assert page.locator("#radius0").input_value()=="51"
    page.locator('[data-look="3"]').click()
    assert not page.locator("#spinEditor").is_visible()
    page.locator('[data-look="8"]').click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    clear_sequence()
    portrait=base/"portrait.mp4"
    run("-loop","1","-i","/tmp/portrait.jpg","-vf",
        "scale=330:500:force_original_aspect_ratio=decrease,pad=360:640:(ow-iw)/2:(oh-ih)/2:color=0x182434,drawbox=x=30:y=570:w=55:h=35:c=green:t=fill",
        "-t","1.2","-r","30","-c:v","libx264","-pix_fmt","yuv420p",portrait)
    # Cover the initial Before frame while leaving clear frames nearby.
    occluded=base/"occluded.mp4"
    run("-i",portrait,"-vf","drawbox=x=0:y=0:w=iw:h=ih:c=black:t=fill:enable='between(t,0.78,0.93)'",
        "-c:v","libx264","-pix_fmt","yuv420p",occluded)
    add("before",occluded)
    add("after",portrait)
    spin_preview()
    assert "Both heads detected using nearby frames" in page.locator("#styleHint").inner_text()
    assert not page.locator("#guide0").is_visible()
    assert len(downloads)==warmed_downloads
    clear_sequence()
    add("before",portrait)
    add("after",portrait)
    spin_preview()
    assert page.locator('[data-look="8"]').get_attribute("aria-pressed")=="true"
    assert "Both heads detected." in page.locator("#styleHint").inner_text()
    assert len(downloads)==warmed_downloads
    requests_before_export=len(downloads)
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert page.locator("#download").is_visible()
    assert len(downloads)==requests_before_export
    with page.expect_download() as spin_download:
        page.locator("#download").click()
    path=base/"spin.mp4"
    spin_download.value.save_as(path)
    def sample(t):
        return run("-i",path,"-ss",t,"-frames:v","1","-vf","scale=180:320","-pix_fmt","gray","-f","rawvideo","-")
    a,b=sample(1.06),sample(1.20)
    assert len(a)==len(b)==180*320
    changes=[abs(x-y) for x,y in zip(a,b)]
    still=sum(changes[280*180:])/(40*180)
    moving=sum(d>18 for d in changes[:260*180])
    print("Head Spin: changed pixels",moving,"background delta",still)
    assert moving>140 and still<3
    # Missing model must leave a working, exportable spin on the device.
    page.evaluate("async()=> (await import('/ffl-vision/v1/head_spin.mjs?mode=detect3')).releaseDetector()")
    page.route("**/selfie.tflite",lambda route: route.fulfill(status=503,body=""))
    page.locator('[data-look="3"]').click()
    spin_preview()
    assert page.locator('[data-look="8"]').get_attribute("aria-pressed")=="true"
    assert "unavailable" in page.locator("#styleHint").inner_text()
    assert page.locator("#guide0").is_visible()
    page.locator("#guide0").click(position={"x":78,"y":104})
    page.locator("#guide1").click(position={"x":78,"y":104})
    page.locator("#preview").click()
    page.wait_for_timeout(150)
    assert page.locator('[data-look="8"]').get_attribute("aria-pressed")=="true"
    page.locator("#export").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    with page.expect_download() as manual:
        page.locator("#download").click()
    path=base/"manual.mp4"
    manual.value.save_as(path)
    a,b=sample(1.06),sample(1.20)
    changes=[abs(x-y) for x,y in zip(a,b)]
    print("Manual spin movement",sum(d>18 for d in changes[:260*180]))
    assert sum(d>18 for d in changes[:260*180])>140
    assert sum(changes[280*180:])/(40*180)<3
    page.unroute("**/selfie.tflite")
    page.locator("#retryDetector").click()
    page.wait_for_function("()=>!document.querySelector('#settings').disabled")
    assert "Both heads detected." in page.locator("#styleHint").inner_text()
    client.close()
    assert overflow[0]<=overflow[1]
    print("Passed reel rendering, audio decode, logo, transitions and cancellation.")
    browser.close()
