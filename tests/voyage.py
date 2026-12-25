"""Run with Python Playwright and Chromium against a locally served game/."""
from pathlib import Path
from math import hypot
import os
from playwright.sync_api import sync_playwright

URL = os.getenv("GAME_URL", "http://127.0.0.1:8080/")
STOPS = {
    "pine": [(880, 1330), (700, 1420), (470, 1010), (810, 1330)],
    "bell": [(1760, 1400), (1960, 1520), (2180, 1060), (1830, 1400)],
    "crown": [(1300, 745), (1550, 520), (1300, 360), (1300, 685)],
}
# Advance the real frame callback deterministically. Only read game state.
CLOCK = """let callback, now;
window.requestAnimationFrame = fn => { callback = fn; };
window.tick = count => {
  if (!now) now = performance.now();
  while (count--) callback(now += 50);
  const s = window.__fogbell.state;
  return { screen:s.screen, mode:s.mode, prompt:s.prompt, quest:s.questText,
    x:s.player.x, y:s.player.y, bells:s.bellsLit, gears:s.gears,
    vx:s.boat.vx, vy:s.boat.vy, leg:s.ship.leg, sent:s.signaled,
    letters:s.letters.size, ship:[s.ship.x,s.ship.y], time:s.winTime, active:s.ship.active };
};"""

def play(browser, size, order):
    page = browser.new_page(viewport=dict(zip(("width", "height"), size)))
    issues, requests = [], set()
    page.on("console", lambda m: issues.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: issues.append(str(e)))
    page.on("websocket", lambda socket: issues.append(socket.url))
    page.on("requestfailed", lambda r: issues.append(r.url))
    page.on("response", lambda r: issues.append(r.status) if r.status >= 400 else None)

    def local(route):
        path = route.request.url.removeprefix(URL)
        if path in {"", "src/main.js", "src/audio.js", "src/world.js", "src/render.js"}:
            requests.add(path)
            route.continue_()
        else:
            issues.append(route.request.url)
            route.abort()

    page.route("**/*", local)
    page.add_init_script(CLOCK)
    page.goto(URL)

    def tick(n=1):
        return page.evaluate("n => tick(n)", n)

    def shot(name):
        if directory := os.getenv("CAPTURE"):
            page.screenshot(path=Path(directory) / f"{size[0]}-{name}.jpg", quality=91)
    keyboard = page.keyboard
    held = set()

    def steer(keys):
        for key in held - keys:
            keyboard.up(key)
        for key in keys - held:
            keyboard.down(key)
        held.clear()
        held.update(keys)

    def travel(point, radius):
        for _ in range(160):
            s = tick(0)
            dx, dy = point[0] - s["x"], point[1] - s["y"]
            if hypot(dx, dy) < radius:
                steer(set())
                return s
            if s["mode"] == "sail":
                dx -= 0.22 * s["vx"]
                dy -= 0.22 * s["vy"]
            keys = {"Shift"}
            if abs(dx) > 10:
                keys.add("d" if dx > 0 else "a")
            if abs(dy) > 10:
                keys.add("s" if dy > 0 else "w")
            steer(keys)
            tick(2 if hypot(dx, dy) > 100 else 1)
        raise AssertionError((point, s))

    def act(point, radius, hint, click=False):
        s = travel(point, radius)
        assert hint in s["prompt"], s
        if click:
            page.mouse.click(175, 350)
        else:
            keyboard.press("e")
        return tick()

    assert tick()["screen"] == "title"
    keyboard.press("Enter")
    tick(18)
    shot("start")
    keyboard.press("m")
    keyboard.press("m")
    keyboard.down("w")
    pos = tick(4)
    page.evaluate("dispatchEvent(new Event('blur'))")
    assert pos["y"] == tick(3)["y"]
    keyboard.up("w")
    keyboard.down("e")
    keyboard.down("e")
    keyboard.up("e")
    assert tick()["mode"] == "sail"
    for i, name in enumerate(order):
        if i == 0:
            keyboard.press("Space")
            assert page.evaluate("window.__fogbell.state.gust") > 0
            keyboard.down("w")
            assert tick(5)["vy"] < -90
            keyboard.up("w")
            tick(21)
            keyboard.press("l")
            assert "Lost mail" in tick()["quest"]
            keyboard.press("l")
        dock, gear, tower, landing = STOPS[name]
        s = act(dock, 145, "Land at")
        assert s["mode"] == "walk" and s["vx"] == s["vy"] == 0, s
        assert "Board" in s["prompt"], s
        if i == 0:
            keyboard.press("e")
            assert tick()["mode"] == "sail"
            keyboard.press("e")
            assert tick()["mode"] == "walk"
            s = act(tower, 75, "Bring")
            assert not s["bells"] and not s["gears"], s
        s = act(gear, 50, "Pick up", click=(i == 1))
        tick(8)
        shot(name + "-gear")
        assert s["gears"] == 1 and name in s["quest"].lower(), s
        if size[0] > 600:
            site = {"pine": (560,1180), "bell": (2050,1230), "crown": (1120,470)}[name]
            keyboard.press("l")
            assert "Recover" in tick()["quest"]
            s = act(site, 42, "Recover")
            assert s["letters"] == i+1, s
            if i < 2:
                keyboard.press("l")
            keyboard.press("e")
            assert tick()["letters"] == i+1
        s = act(tower, 70, "Mend")
        assert s["bells"] == i+1 and s["gears"] == 0, s
        tick(14)
        shot(name)
        s = act(landing, 36, "Board")
        assert s["mode"] == "sail", s
        print(size, name, s["bells"], s["quest"], flush=True)
    # Allow the ship to arrive first on the second trip.
    if size[0] < 600:
        s = tick(185)
        assert s["ship"] == [1420,1080] and not s["sent"] and s["screen"] == "play", s
    travel((1420,1080), 130)
    tick(5)
    shot("signal")
    s = act((1420,1080), 155, "Signal")
    assert s["sent"] and s["active"], s
    tick(30)
    shot("home")
    s = tick(190)
    assert s["screen"] == "win" and s["ship"] == [1300,1835], s
    assert s["letters"] == (3 if size[0] > 600 else 0)
    shot("win")
    with page.expect_navigation():
        keyboard.press("r")
    assert tick()["screen"] == "title"
    print(size, "win", s["time"], sorted(requests), "issues", issues, flush=True)
    assert len(requests) == 5 and not issues
    page.close()

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/chromium"))
    print(browser.version, flush=True)
    play(browser, (1280,800), ["pine","bell","crown"])
    play(browser, (390,844), ["crown","pine","bell"])
    browser.close()
