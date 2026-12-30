import { PLANETS } from './core/stages.js';
import { alignments, WINDOW } from './core/resonance.js';

const $ = (s, r = document) => r.querySelector(s);
const fmt = (n, d = 1) => n.toFixed(d).replace('.', ',');
const SPAN = 24; // secondes affichées

export class Hud {
  constructor() {
    this.root = $('#hud');
    this.canvas = $('#timeline canvas');
    this.ctx = this.canvas.getContext('2d');
    this.cache = new Map();
    this.cards = PLANETS.map((p, i) => {
      const el = document.createElement('div');
      el.className = 'card';
      el.style.setProperty('--c', p.color);
      el.innerHTML = `<header><kbd>${i + 1}</kbd><b>${p.name}</b><span class="here"></span><span class="rate"></span></header>
        <div class="gauge"><em hidden></em><i></i></div><small></small>`;
      $('#planets').append(el);
      return { el, here: $('.here', el), rate: $('.rate', el), band: $('em', el), pin: $('i', el), info: $('small', el) };
    });
  }

  // n'écrit dans le DOM que si la valeur change
  set(el, prop, value) {
    let c = this.cache.get(el);
    if (!c) this.cache.set(el, c = {});
    if (c[prop] === value) return;
    c[prop] = value;
    if (prop === 'text') el.textContent = value;
    else if (prop.startsWith('.')) el.classList.toggle(prop.slice(1), value);
    else if (prop === 'hidden') el.hidden = value;
    else el.style[prop] = value;
  }

  stage(stage, lit) {
    this.set($('#stage'), 'text', stage ? stage.name : 'Les trois étoiles brillent');
    this.set($('#goal'), 'text', stage ? stage.goal : 'Horizon stabilisé. Tu peux continuer à explorer.');
    document.querySelectorAll('#stars i').forEach((e, i) => e.classList.toggle('on', i < lit));
    $('#chain').innerHTML = stage && stage.count > 1 ? '<i></i>'.repeat(stage.count) : '';
  }

  toast(text, ms = 2400) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => t.classList.remove('on'), ms);
  }

  update(s) {
    s.planets.forEach((p, i) => {
      const c = this.cards[i];
      const d = p.def;
      const pct = (o) => `${((o - d.min) / (d.max - d.min)) * 100}%`;
      this.set(c.el, '.sel', s.selected === i);
      this.set(c.here, 'text', s.here === i ? 'tu es ici' : '');
      this.set(c.rate, 'text', `×${fmt(p.rate, 2)}`);
      this.set(c.pin, 'left', pct(p.orbit));
      const b = s.stage?.bands[i];
      this.set(c.band, 'hidden', !b);
      if (b) { this.set(c.band, 'left', pct(b[0])); this.set(c.band, 'right', `calc(100% - ${pct(b[1])})`); }
      const e = s.echoes[i];
      this.set(c.info, 'text', p.shadow ? 'Paradoxe ! Une ombre rôde' : e ? `Écho : boucle de ${fmt(e.period(p.rate))} s` : 'Aucun écho');
    });
    document.querySelectorAll('#chain i').forEach((e, i) => e.classList.toggle('on', i < s.chain));
    this.set($('#hole .bar i'), 'transform', `scaleX(${s.danger.toFixed(3)})`);
    this.set($('#hole'), '.danger', s.danger > 0.75);
    this.set($('#hole small'), 'text', s.danger > 0.75 ? `Éloigne ${s.threat} !` : s.frozen ? 'figé par la résonance' : '');
    this.guide(s.tip);
    this.set($('#prompt'), 'text', s.prompt);
    this.set($('#rec'), '.on', Boolean(s.recording));
    if (s.recording) this.set($('#rec span'), 'text', `Enregistrement ${fmt(s.recording.t)} / 20 s locales`);
    this.timeline(s);
  }

  guide(g) {
    const el = $('#guide');
    this.set(el, 'hidden', !g);
    if (!g) return;
    const [n, total, title] = g.phase;
    this.set($('.phase', el), 'text', total ? `Étape ${n} sur ${total} · ${title}` : title);
    this.set($('kbd', el), 'text', g.keys.join(' + '));
    this.set($('.say', el), 'text', g.text);
    const waiting = g.wait !== undefined;
    this.set($('.count', el), 'text', waiting ? fmt(Math.max(0, g.wait)) : '');
    this.set(el, '.wait', waiting);
    this.set(el, '.now', Boolean(g.now));
  }

  timeline(s) {
    const cv = this.canvas;
    const dpr = Math.min(2, devicePixelRatio);
    const w = Math.round(cv.clientWidth * dpr);
    const h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = this.ctx;
    g.clearRect(0, 0, w, h);
    const left = 62 * dpr;
    const X = (t) => left + (t / SPAN) * (w - left - 4 * dpr);
    const row = h / 3;
    const lists = PLANETS.map((_, i) => s.echoes[i]?.upcoming(s.planets[i].rate, SPAN) ?? []);
    const needed = s.stage?.required ?? [];
    const auto = needed.filter((i) => s.echoes[i]?.strikes.length);
    // colonnes dorées : tous les échos utiles frappent ensemble
    if (auto.length > 1) {
      g.fillStyle = 'rgba(255,197,107,.3)';
      const half = ((WINDOW / 2) / SPAN) * (w - left);
      for (const t of alignments(auto.map((i) => lists[i]))) g.fillRect(X(t) - half, 0, half * 2, h);
    }
    g.font = `${12 * dpr}px Bahnschrift, "Segoe UI", sans-serif`;
    g.textBaseline = 'middle';
    PLANETS.forEach((p, i) => {
      const y = row * (i + 0.5);
      g.globalAlpha = needed.includes(i) ? 1 : 0.4;
      g.fillStyle = p.color;
      g.fillText(p.name, 0, y);
      g.fillStyle = 'rgba(255,255,255,.16)';
      g.fillRect(left, y - dpr / 2, w - left, dpr);
      g.fillStyle = p.color;
      for (const t of lists[i]) {
        const close = t < 1 ? 1 + (1 - t) * 0.5 : 1;
        g.fillRect(X(t) - 2 * dpr, y - 8 * dpr * close, 4 * dpr, 16 * dpr * close);
      }
      if (!lists[i].length) {
        g.fillStyle = '#a3a9c2';
        const label = s.here === i ? 'à toi de frapper' : s.echoes[i] ? 'écho sans frappe' : 'pas d’écho';
        g.clearRect(left + 6 * dpr, y - 2 * dpr, g.measureText(label).width + 8 * dpr, 4 * dpr);
        g.fillText(label, left + 10 * dpr, y);
      }
    });
    g.globalAlpha = 1;
    g.fillStyle = '#fff';
    g.fillRect(left - dpr, 0, 2 * dpr, h);
  }
}
