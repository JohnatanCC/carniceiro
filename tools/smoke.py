"""Smoke test no Chrome headless: sobe o preview, joga alguns segundos e tira capturas."""
import subprocess, sys, time, json, os
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/shots"
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen(["npx", "vite", "preview", "--port", "4179", "--strictPort"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
errors = []
try:
    time.sleep(2.5)
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio"])
        pg = b.new_page(viewport={"width": 1280, "height": 720})
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("response", lambda r: errors.append("404 " + r.url) if r.status == 404 else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto("http://localhost:4179/?nolock&seed=1")
        pg.screenshot(path=f"{OUT}/00_menu.png")
        pg.click("text=Entrar na escola")
        pg.wait_for_function("window.__dbg !== undefined", timeout=60000)
        time.sleep(2)
        def shot(name, js=None, wait=1.2):
            if js: pg.evaluate(js)
            time.sleep(wait); pg.screenshot(path=f"{OUT}/{name}.png")
        far = "const {game:g,controls:c}=window.__dbg; g.monster.update=()=>{}; g.monster.x=4.5; g.monster.z=15.5; g.monster.y=3.5;"
        shot("01_saguao", far + "c.yaw=0;c.pitch=0;")
        shot("02_corredor_sul", "const {game:g,controls:c}=window.__dbg; g.player.x=23.5;g.player.z=35.5;g.player.y=0;c.yaw=Math.PI/2;")
        shot("03_patio", "const {game:g,controls:c}=window.__dbg; g.player.x=22.5;g.player.z=31.5;c.yaw=0.3;")
        shot("04_sala1", "const {game:g,controls:c}=window.__dbg; g.player.x=38.5;g.player.z=11.5;c.yaw=-2.2;")
        shot("05_escada", "const {game:g,controls:c}=window.__dbg; g.player.x=39.5;g.player.z=41.0;c.yaw=-2.4;")
        shot("06_vestiario", "const {game:g,controls:c}=window.__dbg; g.player.x=29.5;g.player.z=39.5;g.player.y=3.5;c.yaw=Math.PI;")
        shot("07_carniceiro", "const {game:g,controls:c}=window.__dbg; g.player.x=35.5;g.player.z=30.5;g.player.y=3.5;c.yaw=Math.PI; g.monster.x=35.5;g.monster.z=34.0;g.monster.y=3.5;g.monster.yaw=Math.PI;g.monster.state='wait';")
        shot("08_armario_nevoa", "const {game:g,controls:c}=window.__dbg; const l=g.map.lockers[8]; g.player.x=l.cx+0.5+1.2;g.player.z=l.cz+0.5-2.6;g.player.y=0;c.yaw=Math.atan2(1.2,-2.6); g.monster.state='inLocker';g.monster.lockerId=8;g.monster.fog=true;g.monster.x=l.cx+.5;g.monster.z=l.cz+.5;g.monster.y=0;l.locked=true;", 2.5)
        shot("09_teto", "const {game:g,controls:c}=window.__dbg; g.monster.fog=false; g.player.x=10.5;g.player.z=36.5;g.player.y=0;c.yaw=0;c.pitch=0.75; g.monster.state='ceiling';g.monster.onCeiling=true;g.monster.x=10.5;g.monster.z=33.5;g.monster.y=0;")
        shot("10_cura_skill", "const {game:g,controls:c}=window.__dbg; c.pitch=0; g.monster.state='wait';g.monster.onCeiling=false;g.monster.x=4.5;g.monster.z=15.5;g.monster.y=3.5; g.player.hp=2;g.player.medkit=4;g.player.keys=2;g.player.locks=3; c.keys.add('KeyQ'); setTimeout(()=>{g.skill={phase:'run',t:0.3,angle:0.27,zone:0.6,len:0.13}},600)", 0.9)
        st = pg.evaluate("(()=>{const {game:g,controls:c}=window.__dbg; c.keys.clear(); return {status:g.status, hp:g.player.hp, action:g.player.action&&g.player.action.kind, t:g.time}})()")
        # jogo real: restaura a IA e deixa correr
        pg.evaluate("const {game:g}=window.__dbg; delete g.monster.update; g.player.x=35.5;g.player.z=40.5;g.player.y=0; g.monster.x=35.5;g.monster.z=33.5;g.monster.y=0;g.monster.state='patrol';g.monster.path=[{x:35.5,y:0,z:39.5}];")
        time.sleep(1.2); pg.screenshot(path=f"{OUT}/11_perseguicao.png")
        time.sleep(7); pg.screenshot(path=f"{OUT}/12_morte.png")
        end = pg.evaluate("(()=>{const {game:g}=window.__dbg; return {status:g.status, hp:g.player.hp}})()")
        fps = pg.evaluate("new Promise(r=>{let n=0;const t0=performance.now();const f=()=>{n++; if(performance.now()-t0>2000) r(n/2); else requestAnimationFrame(f)}; f()})")
        print(json.dumps({"mid": st, "end": end, "fps_swiftshader": fps, "errors": errors[:8]}, ensure_ascii=False))
        b.close()
finally:
    srv.terminate()
