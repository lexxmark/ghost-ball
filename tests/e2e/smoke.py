"""Browser smoke test for the built page.

  npm run build:local && python3 tests/e2e/smoke.py [screenshot-dir] [parts]
Needs: pip install playwright ; playwright install chromium
"""
import os, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
URL = 'file://' + os.path.join(ROOT, 'dist', 'test.html')
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
# Optional second argument: comma-separated parts to run (basic, endstate, games, progressive, advice, phone-ru). Default: all.
PARTS = sys.argv[2].split(',') if len(sys.argv) > 2 else None
want = lambda part: PARTS is None or part in PARTS
STATE = "() => window.__gb.S"
OPEN_MORE = "document.querySelectorAll('details.more').forEach(d => { d.open = true; })"  # the full breakdown is folded

def shot(pg, name):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + '.png'))

def open_page(browser, errs, **ctx):
    pg = browser.new_context(**ctx).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
    pg.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    pg.goto(URL); pg.wait_for_timeout(900)
    return pg

def choose(pg, select, value):
    pg.click('.tabs button[data-tab="setup"]'); pg.select_option(select, value); pg.wait_for_timeout(300)

def play(pg):
    pg.click('#btnShoot')
    pg.wait_for_function("() => window.__gb.S.phase === 'debrief'", timeout=60000)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    errs = []
    pg = open_page(b, errs, viewport={'width': 1280, 'height': 760})

    if want('basic'):
        # every drill solves
        n = pg.evaluate("document.querySelectorAll('#sDrill option').length")
        for i in range(n):
            choose(pg, '#sDrill', str(i))
            assert pg.evaluate("() => !!window.__gb.S.plan.solve.window"), 'drill %d has no aim window' % i

        # play a drill with a guess; the coach explains, tests and ranks it
        choose(pg, '#sDrill', '8')
        pg.click('#tools button[data-tool="guess"]')
        box = pg.evaluate("() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.left, r.top]; }")
        xy = pg.evaluate("() => window.__gb.toScreen(0.1, 0.1)")
        pg.mouse.click(box[0] + xy[0], box[1] + xy[1]); pg.wait_for_timeout(200)
        assert pg.evaluate("() => !!window.__gb.S.guess"), 'guess marker not set'
        play(pg); pg.wait_for_timeout(2500)
        pg.evaluate(OPEN_MORE)
        text = pg.inner_text('#debrief')
        for needle in ['What the cue ball did', 'Your guess', 'Replayed 120 times', 'Shot choice']:
            assert needle in text, 'debrief lacks: ' + needle
        shot(pg, 'desktop-debrief')
        pg.click('#btnCompare'); pg.wait_for_timeout(400); assert 'three tip heights' in pg.inner_text('#coachExtra')
        pg.click('#btnSuggest'); pg.wait_for_timeout(2500); assert 'Ways to reach the target' in pg.inner_text('#coachExtra')
        pg.click('#btnRank'); pg.wait_for_timeout(2500); assert 'easiest first' in pg.inner_text('#coachExtra')
        shot(pg, 'desktop-ranking')
        pg.click('#coachExtra button[data-pick="0"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("() => window.__gb.S.phase") == 'plan'

        # save a position, clear, load it back
        before = pg.evaluate("() => window.__gb.S.balls.filter(b => b.on).length")
        pg.click('.tabs button[data-tab="setup"]'); pg.click('#btnSave'); pg.click('#btnCode')
        code = pg.input_value('#posCode'); assert code.startswith('gb1'), code
        pg.click('#btnClear'); assert pg.evaluate("() => window.__gb.S.balls.filter(b => b.on).length") == 1
        pg.click('.tabs button[data-tab="setup"]'); pg.fill('#posCode', code); pg.click('#btnCodeLoad'); pg.wait_for_timeout(300)
        assert pg.evaluate("() => window.__gb.S.balls.filter(b => b.on).length") == before, 'position did not load'

        # 9-ball: break, then the rules name the lowest ball
        choose(pg, '#sGame', '9')
        assert 'Break shot' in pg.inner_text('#cardText')
        shot(pg, 'desktop-9ball-rack')
        play(pg); pg.wait_for_timeout(300)
        pg.click('#btnKeep'); pg.wait_for_timeout(300)
        card = pg.inner_text('#cardText'); assert 'first' in card and 'Inning' in card, card

        # 8-ball: break, open table
        choose(pg, '#sGame', '8'); play(pg); pg.click('#btnKeep'); pg.wait_for_timeout(300)
        card = pg.inner_text('#cardText'); assert 'Open table' in card or 'Ball in hand' in card or 'Rack' in card, card
        pg.click('#btnRules'); pg.wait_for_timeout(200); assert '8-ball' in pg.inner_text('#gameMemos'); shot(pg, 'desktop-rules'); pg.click('#rulesClose')

    if want('endstate'):
        # nothing left to play: the table says so and offers the next step instead of asking for a shot
        def vis(sel): return pg.evaluate("(s) => { const e = document.querySelector(s); return !!e && !e.closest('[hidden]'); }", sel)
        choose(pg, '#sGame', 'drill'); choose(pg, '#sDrill', '0'); pg.click('.tabs button[data-tab="shot"]')
        play(pg)
        assert pg.inner_text('#btnKeep') == 'Set up again', pg.inner_text('#btnKeep')
        pg.click('#btnKeep'); pg.wait_for_timeout(400)
        assert pg.evaluate("() => window.__gb.S.balls.filter(b => b.on).length") == 2 and vis('#btnShoot') and not vis('#endcard')
        pg.click('.tabs button[data-tab="setup"]'); pg.click('#btnClear'); pg.wait_for_timeout(300)
        assert vis('#endcard') and not vis('#btnShoot') and not vis('#aimbar') and not vis('#tools'), 'empty table still asks for a shot'
        assert 'put balls back' in pg.inner_text('#endText'), pg.inner_text('#endText')
        pg.click('#tray button[data-ball="3"]'); pg.wait_for_timeout(300)
        assert not vis('#endcard') and vis('#btnShoot'), 'putting a ball back should bring the shot controls back'
        pg.click('#btnClear'); pg.wait_for_timeout(200); pg.click('#btnEndNext'); pg.wait_for_timeout(400)
        assert pg.evaluate("() => window.__gb.cfg.drill") == 1 and vis('#btnShoot')
        # winning a 9-ball rack: Play on becomes New rack
        choose(pg, '#sGame', '9')
        pg.evaluate("""() => { const g = window.__gb, S = g.S, p = S.T.pockets[3];
            S.balls.forEach(x => { x.on = false; });
            Object.assign(S.balls[9], { x: p.tx - 0.25, y: p.ty - 0.15, on: true }); Object.assign(S.balls[0], { x: p.tx - 0.75, y: p.ty - 0.45, on: true });
            S.gameState = { breakShot: false, innings: 3, over: null };
            S.tool = 'pot'; S.sel.free = null; S.sel.chain = [9]; S.sel.pocket = 3; Object.assign(S.shot, { speed: 2.2, a: 0, b: -0.3, aimOff: 0 });
            g.sync(); S.planDirty = true; }""")
        pg.wait_for_timeout(400); play(pg)
        assert pg.evaluate("() => window.__gb.S.gameState.over") == 'won' and pg.inner_text('#btnKeep') == 'New rack'
        pg.click('#btnKeep'); pg.wait_for_timeout(400)
        assert pg.evaluate("() => window.__gb.S.balls.filter(b => b.on).length") == 10 and vis('#btnShoot')
        shot(pg, 'endstate-new-rack')
        choose(pg, '#sGame', 'drill'); choose(pg, '#sDrill', '0')

    if want('games'):
        # snooker: 21 object balls on a 12 ft table, reds on, the sight view sits on the cue
        choose(pg, '#sGame', 'snooker')
        assert pg.evaluate("() => window.__gb.S.balls.filter(b => b.on).length") == 22 and pg.evaluate("() => window.__gb.S.T.family") == 'snooker'
        assert 'Reds are on' in pg.inner_text('#cardText'), pg.inner_text('#cardText')
        shot(pg, 'snooker-top')
        pg.click('#views button[data-view="sight"]'); pg.wait_for_timeout(400); shot(pg, 'snooker-sight')
        # "My view": starts as the sight view, the head can be moved, and the position survives a reload
        box = pg.evaluate("() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.left, r.top]; }")
        pg.click('#views button[data-view="mine"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("() => window.__gb.cfg.eye") == {'h': 0.12, 'side': 0, 'back': 0.72}
        pg.mouse.move(box[0] + 400, box[1] + 400); pg.mouse.down(); pg.mouse.move(box[0] + 460, box[1] + 320, steps=6); pg.mouse.up(); pg.wait_for_timeout(200)
        eye = pg.evaluate("() => window.__gb.cfg.eye")
        assert eye['h'] > 0.25 and eye['side'] > 0.05, eye
        shot(pg, 'snooker-my-view')
        pg.reload(); pg.wait_for_timeout(1200)
        assert pg.evaluate("() => window.__gb.cfg.eye") == eye, 'my view was not remembered'
        pg.click('#views button[data-view="mine"]'); pg.click('#eyeReset')
        assert pg.evaluate("() => window.__gb.cfg.eye.h") == 0.12
        # sight view: dragging sideways swings the cue by the wheel's current step
        pg.click('#views button[data-view="sight"]'); pg.wait_for_timeout(200)
        pg.mouse.move(box[0] + 400, box[1] + 300); pg.mouse.down(); pg.mouse.move(box[0] + 520, box[1] + 300, steps=6); pg.mouse.up(); pg.wait_for_timeout(200)
        assert abs(pg.evaluate("() => window.__gb.S.shot.aimOff") + 1.0) < 0.02, 'a 120 px drag at 0.1 per tick should turn the cue 1 degree right'
        pg.click('#aim0')
        pg.click('#views button[data-view="stand"]'); pg.wait_for_timeout(300); shot(pg, 'snooker-stand')
        pg.click('#views button[data-view="top"]')
        play(pg); pg.wait_for_timeout(300); pg.click('#btnKeep'); pg.wait_for_timeout(300)
        assert 'Visit' in pg.inner_text('#cardText') or 'break' in pg.inner_text('#cardText'), pg.inner_text('#cardText')
        pg.click('.tabs button[data-tab="coach"]'); pg.click('#btnRank'); pg.wait_for_timeout(6000)
        assert 'ed to the' in pg.inner_text('#coachExtra') or 'No plain pot' in pg.inner_text('#coachExtra'), pg.inner_text('#coachExtra')

        # pyramid: big balls, a rack of 15, and a cue-ball pot off another ball that scores
        choose(pg, '#sGame', 'pyramid')
        assert abs(pg.evaluate("() => window.__gb.S.T.R") - 0.034) < 1e-9 and 'Break' in pg.inner_text('#cardText')
        assert not pg.evaluate("document.getElementById('potCueRow').hidden"), 'pyramid should offer the cue-ball pot'
        shot(pg, 'pyramid-top')
        pg.evaluate("""() => { const g = window.__gb, S = g.S, p = S.T.pockets[3];
            S.balls.forEach(b => { b.on = false; }); const ob = [p.tx - 0.16, p.ty - 0.34];
            Object.assign(S.balls[1], { x: ob[0], y: ob[1], on: true }); Object.assign(S.balls[0], { x: ob[0] - 0.45, y: ob[1] - 0.22, on: true });
            Object.assign(S.balls[5], { x: -0.5, y: 0, on: true });
            S.gameState = { breakShot: false, score: 2, visits: 3, over: null };
            S.tool = 'pot'; S.sel.free = null; S.sel.chain = [1]; S.sel.pocket = 3; Object.assign(S.shot, { speed: 2.0, a: 0, b: 0.4 });
            g.sync(); S.planDirty = true; }""")
        pg.click('.tabs button[data-tab="shot"]'); pg.check('#potCue'); pg.wait_for_timeout(500)
        assert pg.evaluate("() => !!(window.__gb.S.plan.carom && window.__gb.S.plan.solve.window)"), 'no aim found for the cue-ball pot'
        assert 'cue ball off' in pg.inner_text('#planInfo'), pg.inner_text('#planInfo')
        # the aim wheel is fine enough for pyramid: its smallest step is well inside the pot window
        margin = pg.evaluate("() => window.__gb.S.plan.solve.margin * 180 / Math.PI")
        pg.click('#aimGear'); assert '0.01' in pg.inner_text('#aimGear'), pg.inner_text('#aimGear')
        assert margin > 0.02, 'window %.3f deg is too small to test against' % margin
        w = pg.evaluate("() => { const r = document.getElementById('aimWheel').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }")
        pg.mouse.move(w[0], w[1]); pg.mouse.down(); pg.mouse.move(w[0] + 120, w[1], steps=8); pg.mouse.up(); pg.wait_for_timeout(200)
        assert abs(pg.evaluate("() => window.__gb.S.shot.aimOff") + 0.1) < 0.003, 'a 120 px drag in the finest gear should turn the cue 0.1 degree'
        for _ in range(10): pg.keyboard.press('ArrowLeft')
        pg.wait_for_timeout(200)
        assert abs(pg.evaluate("() => window.__gb.S.shot.aimOff")) < 1e-6, 'ten 0.01 degree key steps should bring the cue back'
        pg.keyboard.press('ArrowUp'); pg.keyboard.press('ArrowRight'); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(200)
        assert abs(pg.evaluate("() => window.__gb.S.shot.aimOff") + 0.2) < 1e-6 and not pg.evaluate("() => window.__gb.S.plan.sim.pocketed.some(p => p.id === 0)"), 'two coarse steps off line should miss'
        pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(200)
        shot(pg, 'pyramid-cue-pot-plan')
        play(pg); pg.wait_for_timeout(1500)
        res = pg.evaluate("() => { const S = window.__gb.S; return [S.gameState.score, S.balls[1].on, S.ballInHand, S.last.verdict.fouls.length]; }")
        assert res == [3, False, True, 0], res
        assert 'Potted' in pg.inner_text('#debrief') and 'comes off the table' in pg.inner_text('#debrief'), pg.inner_text('#debrief')[:300]
        shot(pg, 'pyramid-cue-pot-debrief')

    if want('progressive'):
        # progressive drills: scored as at the table, made by turning the cue yourself, run moves up and down
        for mode in ['prog-pool', 'prog-snooker', 'prog-pyramid']:
            choose(pg, '#sGame', mode)
            n_prog = pg.evaluate("document.querySelectorAll('#sDrill option').length"); assert n_prog == 6, n_prog
            choose(pg, '#sDrill', '0')  # cut shots
            card = pg.inner_text('#cardText'); assert 'Level' in card and 'Attempt 1 of 10' in card, card
            info = pg.inner_text('#planInfo'); assert 'Cut' not in info and 'window' not in info, 'scored drill gives the answer away: ' + info
            assert pg.evaluate("() => window.__gb.S.plan.manual && window.__gb.S.shot.aimOff === 0"), 'the cue should start at the ball centre'
            # turn the cue onto the middle of the pot window, as the player would with the wheel
            pg.evaluate("() => { const S = window.__gb.S, p = S.plan, base = p.phi - S.shot.aimOff * Math.PI / 180; S.shot.aimOff = (p.solve.phi - base) * 180 / Math.PI; S.planDirty = true; }")
            pg.wait_for_timeout(300); level = pg.evaluate("() => window.__gb.S.run.level")
            play(pg); pg.wait_for_timeout(1500)
            text = no_gaps(pg, mode + ' made') if False else pg.inner_text('#debrief')
            assert text.startswith('Made') and 'Up a level' in text and 'inside the pot window' in text, text[:400]
            assert pg.evaluate("() => window.__gb.S.run.level") == level + 1
            shot(pg, mode + '-made')
            # try again: practice only, the run does not change
            pg.click('#btnRetry'); pg.wait_for_timeout(200)
            pg.evaluate("() => { window.__gb.S.shot.aimOff += 3; window.__gb.S.planDirty = true; }"); pg.wait_for_timeout(300)
            play(pg); pg.wait_for_timeout(800)
            assert 'not scored' in pg.inner_text('#debrief') and pg.evaluate("() => window.__gb.S.run.attempt") == 2
            # next attempt is laid out one level harder; a clear miss moves back down
            pg.click('#btnKeep'); pg.wait_for_timeout(300)
            assert 'Attempt 2 of 10' in pg.inner_text('#cardText'), pg.inner_text('#cardText')
            pg.evaluate("() => { window.__gb.S.shot.aimOff = 4; window.__gb.S.planDirty = true; }"); pg.wait_for_timeout(300)
            play(pg); pg.wait_for_timeout(800)
            assert pg.inner_text('#debrief').startswith('Missed') and pg.evaluate("() => window.__gb.S.run.level") == level
            pg.click('#btnKeep'); pg.wait_for_timeout(200)
        # coach waits until after the shot
        pg.click('.tabs button[data-tab="coach"]'); pg.click('#btnRank'); pg.wait_for_timeout(200)
        assert 'after the shot' in pg.inner_text('#coachExtra')
        # a whole run of the lag drill: speed is fine enough, the run ends, the best score is kept
        choose(pg, '#sGame', 'prog-pool'); choose(pg, '#sDrill', '5')
        assert pg.evaluate("() => window.__gb.S.prog.drill.id") == 'lag'
        for i in range(10):
            pg.evaluate("() => { window.__gb.S.shot.speed = 0.5; window.__gb.S.planDirty = true; }"); pg.wait_for_timeout(150)
            play(pg); pg.wait_for_timeout(300)
            if i < 9: pg.click('#btnKeep'); pg.wait_for_timeout(150)
        assert 'Run finished' in pg.inner_text('#debrief'), pg.inner_text('#debrief')[:300]
        hist = pg.evaluate("() => JSON.parse(localStorage.getItem('ghostball.progressive'))['pool:lag']")
        assert len(hist['runs']) == 1 and hist['next'] == 1, hist
        pg.click('#btnKeep'); pg.wait_for_timeout(200)
        assert 'Attempt 1 of 10' in pg.inner_text('#cardText')
        # fine speed buttons move by about one percent
        pg.click('.tabs button[data-tab="shot"]'); pg.evaluate("() => { window.__gb.S.shot.speed = 3; }"); pg.click('#spdUp'); pg.click('#spdUp')
        assert abs(pg.evaluate("() => window.__gb.S.shot.speed") - 3.06) < 0.005, pg.evaluate("() => window.__gb.S.shot.speed")
        shot(pg, 'prog-lag')
        choose(pg, '#sGame', 'drill')

    if want('advice'):
        # the coach says what to change, and "Try this" plays exactly that
        def advice_text():
            pg.wait_for_function("() => { const a = document.getElementById('advice'); return a && !!a.querySelector('button[data-try], p') && !a.innerText.includes('Working out'); }", timeout=60000)
            return pg.inner_text('#advice')
        def set_shot(js):
            pg.evaluate("() => { const S = window.__gb.S; " + js + " S.planDirty = true; }"); pg.wait_for_timeout(300)
        choose(pg, '#sGame', 'drill'); choose(pg, '#sDrill', '2')  # draw back to a ring
        set_shot("Object.assign(S.shot, { speed: 2.2, a: 0, b: 0, aimOff: 0, elev: 0 });")
        play(pg); text = advice_text(); shot(pg, 'advice-position')
        assert 'Next time:' in text and 'Why:' in text and 'Remember:' in text, text
        pg.click('#advice button[data-try]'); pg.wait_for_timeout(400); play(pg); pg.wait_for_timeout(500)
        d = pg.evaluate("() => { const S = window.__gb.S, c = S.last.facts.cueEnd, t = S.last.cbTarget; return Math.hypot(c.x - t.x, c.y - t.y); }")
        assert d <= 0.1 and pg.evaluate("() => window.__gb.S.last.facts.made"), 'try this missed the ring by %.3f m' % d
        assert 'Nothing to change' in advice_text()
        assert 'Full breakdown' in pg.inner_text('#debrief') and not pg.is_visible('#mcOut'), 'mechanics should be folded'
        # an aiming miss
        pg.click('#btnRetry'); set_shot("S.shot.aimOff = 0.7;")
        play(pg); text = advice_text(); assert 'Aim a touch' in text and 'aim wheel' in text, text
        pg.click('#advice button[data-try]'); pg.wait_for_timeout(400); play(pg); pg.wait_for_timeout(500)
        assert pg.evaluate("() => window.__gb.S.last.facts.made"), 'try this did not pot'
        # pyramid scored drill: windows of hundredths of a degree, and "Try this" still lands in them
        choose(pg, '#sGame', 'prog-pyramid'); choose(pg, '#sDrill', '0')
        play(pg); text = advice_text(); shot(pg, 'advice-pyramid')
        assert pg.inner_text('#debrief').startswith('Missed') and 'Aim a touch' in text, text
        pg.click('#advice button[data-try]'); pg.wait_for_timeout(400); play(pg); pg.wait_for_timeout(500)
        dbt = pg.inner_text('#debrief'); assert dbt.startswith('Made') and 'not scored' in dbt, dbt[:300]
        # Russian
        pg.select_option('#sLang', 'ru'); pg.wait_for_timeout(600)
        assert 'Что изменить' in pg.inner_text('#advice') and '\u27e6' not in pg.inner_text('#debrief')
        pg.select_option('#sLang', 'en'); choose(pg, '#sGame', 'drill')

    if want('phone-ru'):
        # phone: taps select a ball and a pocket
        m = open_page(b, errs, viewport={'width': 390, 'height': 780}, has_touch=True, is_mobile=True, device_scale_factor=2)
        m.tap('.tabs button[data-tab="setup"]'); m.select_option('#sGame', 'scatter'); m.wait_for_timeout(400)
        box = m.evaluate("() => { const r = document.getElementById('gl').getBoundingClientRect(); return [r.left, r.top]; }")
        pts = m.evaluate("() => { const S = window.__gb.S, b = S.balls.find(q => q.on && q.id > 0), k = S.T.pockets[3]; return [window.__gb.toScreen(b.x, b.y), window.__gb.toScreen(k.x, k.y), b.id]; }")
        m.touchscreen.tap(box[0] + pts[0][0], box[1] + pts[0][1]); m.wait_for_timeout(200)
        m.touchscreen.tap(box[0] + pts[1][0], box[1] + pts[1][1]); m.wait_for_timeout(300)
        sel = m.evaluate("() => window.__gb.S.sel")
        assert sel['chain'] == [pts[2]] and sel['pocket'] == 3, sel
        shot(m, 'phone-plan')

        # Russian: picked up from the browser language, every screen fully translated, switchable on the fly
        def no_gaps(page, where):
            text = page.evaluate("document.body.innerText + ' ' + [...document.querySelectorAll('[title],[aria-label]')].map(e => (e.title || '') + ' ' + (e.getAttribute('aria-label') || '')).join(' ')")
            assert '\u27e6' not in text, where + ': untranslated key shown'
            return text
        r = open_page(b, errs, viewport={'width': 1280, 'height': 760}, locale='ru-RU')
        assert r.evaluate("document.documentElement.lang") == 'ru' and 'тренажёр' in r.title()
        assert r.inner_text('.tabs button[data-tab="shot"]') == 'Удар'
        for tab in ['setup', 'coach', 'shot']:
            r.click('.tabs button[data-tab="%s"]' % tab); no_gaps(r, 'ru ' + tab)
        shot(r, 'ru-desktop-plan')
        choose(r, '#sDrill', '8'); play(r); r.wait_for_timeout(2500)
        r.evaluate(OPEN_MORE)
        text = no_gaps(r, 'ru debrief')
        for needle in ['Что сделал биток', 'Удар переигран 120 раз', 'Выбор удара']:
            assert needle in text, 'ru debrief lacks: ' + needle
        shot(r, 'ru-desktop-debrief')
        for btn in ['#btnCompare', '#btnSuggest', '#btnRank']:
            r.click(btn); r.wait_for_timeout(2500); no_gaps(r, 'ru ' + btn)
        shot(r, 'ru-desktop-ranking')
        r.select_option('#sLang', 'en'); r.wait_for_timeout(2500)
        r.evaluate(OPEN_MORE)
        text = no_gaps(r, 'en after switch')
        assert 'What the cue ball did' in text and 'Replayed 120 times' in text and not r.evaluate("/[а-яё]/i.test(document.querySelector('.panel').innerText)"), 'switching to English left Russian behind'
        r.select_option('#sLang', 'ru'); choose(r, '#sGame', '8'); no_gaps(r, 'ru 8-ball'); assert 'Разбой' in r.inner_text('#cardText')
        r.click('#btnRules'); r.wait_for_timeout(200); assert 'Клапштос' in r.inner_text('#physicsMemo') and 'Снукер' in r.inner_text('#gameMemos'); shot(r, 'ru-rules')
        r.click('#rulesClose')
        choose(r, '#sGame', 'prog-pyramid'); no_gaps(r, 'ru progressive'); assert 'Уровень' in r.inner_text('#cardText')
        play(r); r.wait_for_timeout(1500); no_gaps(r, 'ru progressive debrief'); r.click('#btnKeep'); r.wait_for_timeout(200)
        for game, word in [('snooker', 'Играются красные'), ('pyramid', 'Разбой')]:
            choose(r, '#sGame', game); no_gaps(r, 'ru ' + game); assert word in r.inner_text('#cardText'), r.inner_text('#cardText')
            play(r); r.wait_for_timeout(1500); no_gaps(r, 'ru %s debrief' % game); r.click('#btnKeep'); r.wait_for_timeout(200); no_gaps(r, 'ru %s next' % game)

        # Russian on a phone: the toolbar must not run under the Shoot button
        rm = open_page(b, errs, viewport={'width': 390, 'height': 780}, has_touch=True, is_mobile=True, device_scale_factor=2, locale='ru-RU')
        gap = rm.evaluate("document.getElementById('btnShoot').getBoundingClientRect().left - document.getElementById('tools').getBoundingClientRect().right")
        wide = rm.evaluate("Math.max(document.getElementById('views').getBoundingClientRect().right, document.querySelector('.bar').scrollWidth) - window.innerWidth")
        shot(rm, 'ru-phone-plan')
        assert gap >= 0, 'phone toolbar overlaps Shoot by %s px' % -gap
        bar = rm.evaluate("(() => { const r = document.getElementById('aimbar').getBoundingClientRect(), w = document.getElementById('aimWheel').getBoundingClientRect(); return [r.left, window.innerWidth - r.right, w.width]; })()")
        assert bar[0] >= 0 and bar[1] >= 0 and bar[2] > 150, 'phone aim bar does not fit: %s' % bar
        assert wide <= 0, 'phone header or view bar is %s px too wide' % wide

    assert not errs, errs
    print('smoke ok:', ','.join(PARTS) if PARTS else 'all parts')
    b.close()
