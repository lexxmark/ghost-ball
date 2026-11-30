/* Entry point: start each part, then run the frame loop. */
import { S } from './store.js';
import { gfx, stage, initScene, applyTheme, placeCue, showFrame, syncBalls } from './scene.js';
import { updateCamera, toScreen } from './camera.js';
import { updateGuides, drawOverlay } from './guides.js';
import { computePlan } from './planner.js';
import { setupPosition, finishPlayback } from './session.js';
import { initControls, updatePlanInfo, updateHint } from './controls.js';
import { initCoach } from './coachPanel.js';
import { initInput } from './input.js';
import { cfg } from './store.js';
import { setLanguage, detectLanguage } from '../i18n/index.js';

const END_PAUSE = 0.3; // seconds to hold the final frame before the breakdown appears

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  gfx.renderer.setSize(w, h, false); updateCamera(); updateGuides(); drawOverlay();
}

let lastNow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastNow) / 1000 || 0); lastNow = now;
  if (S.phase === 'plan' && S.planDirty) {
    S.planDirty = false; computePlan(); placeCue();
    if (S.view !== 'top' && S.view !== 'walk') updateCamera(); // these views follow the aim
    updateGuides(); updatePlanInfo(); updateHint(); S.dirty = true;
  }
  if (S.phase === 'anim') {
    S.play.t += dt * S.play.rate; showFrame(S.last.sim, S.play.t);
    if (S.play.t >= S.last.sim.t + END_PAUSE) finishPlayback();
  }
  if (S.dirty) { S.dirty = false; gfx.renderer.render(gfx.scene, gfx.camera); }
}

function boot() {
  if (!initScene()) { document.querySelector('#nogl').hidden = false; return; }
  cfg.lang = setLanguage(detectLanguage(cfg.lang, navigator.languages || [navigator.language]));
  initControls(); initCoach(); initInput();
  applyTheme(); setupPosition(); resize();
  const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  if (mq && mq.addEventListener) mq.addEventListener('change', applyTheme);
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);
  if (globalThis.__GB_DEV__) globalThis.__gb = { S, cfg, toScreen: (x, y) => toScreen(x, y, S.T.R), sync: syncBalls }; // test hook, local builds only
  requestAnimationFrame(frame);
}
boot();
