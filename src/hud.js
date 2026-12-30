import { meetings } from './core/resonance.js';
import { strikeTimes } from './core/tutorial.js';
import { MAX_RECORDING } from './core/echo.js';

const $ = (s, r = document) => r.querySelector(s);
const fmt = (n, d = 1) => n.toFixed(d).replace('.', ',');
export const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const FONT = '"Saira Variable", Bahnschrift, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const SPAN = 16; // secondes à venir sur la partition
const ROW = 25;

/** Adapte un canvas à sa taille affichée et renvoie son contexte en pixels CSS. */
function fit(cv) {
  const dpr = Math.min(2, devicePixelRatio);
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.textBaseline = 'middle';
  return { g, w, h };
}

export class Hud {
  constructor() {
    this.root = $('#hud');
    this.scope = $('#scope canvas');
    this.score = $('#score canvas');
    this.cache = new Map();
    this.tick = 0;
  }

  // n'écrit dans le DOM que si la valeur change
  set(el, prop, value) {
    let c = this.cache.get(el);
    if (!c) this.cache.set(el, c = {});
    if (c[prop] === value) return;
    c[prop] = value;
    if (prop === 'text') el.textContent = value;
    else if (prop === 'html') el.innerHTML = value;
    else if (prop.startsWith('.')) el.classList.toggle(prop.slice(1), value);
    else if (prop.startsWith('--')) el.style.setProperty(prop, value);
    else if (prop === 'hidden') el.hidden = value;
    else el.style[prop] = value;
  }

  setLevel(level) {
    this.level = level;
    this.max = Math.max(...level.planets.map((p) => p.max));
    const h = level.count * ROW + 4;
    this.score.style.height = `${h}px`;
    this.root.style.setProperty('--score', `${h + 48}px`);
  }

  stage(stage, lit) {
    this.set($('#stage'), 'text', stage ? stage.name : 'Horizon stabilisé');
    this.set($('#theme'), 'text', stage ? stage.theme : 'Aube');
    this.set($('#goal'), 'text', stage ? stage.goal : 'Les trois étoiles brillent de nouveau.');
    document.querySelectorAll('#stars g').forEach((e, i) => {
      e.classList.toggle('on', i < lit);
      e.classList.toggle('aim', i === lit);
    });
    $('#chain').innerHTML = stage && stage.count > 1 ? '<i></i>'.repeat(stage.count) : '';
  }

  /** tone : 'good', 'bad' ou rien. */
  toast(text, ms = 2400, tone = '') {
    const t = $('#toast');
    t.textContent = text;
    t.className = `on ${tone}`;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => t.classList.remove('on'), ms);
  }

  update(s) {
    s.level = this.level;
    const hot = s.danger > 0.75;
    this.set(this.root, '.danger', hot);
    this.set(this.root, '.recording', Boolean(s.recording));
    this.set(this.root, '.guided', Boolean(s.tip));
    document.querySelectorAll('#chain i').forEach((e, i) => e.classList.toggle('on', i < s.chain));
    this.set($('#meta'), 'text', `${clockText(s.clock)} · ${this.level.rules.name}${s.frozen && s.chain ? ' · trou noir figé' : ''}`);
    this.guide(s.tip);
    this.cue(s.cue);
    this.set($('#prompt'), 'text', s.recording ? '' : s.prompt);
    if (s.recording) {
      this.set($('#rec span'), 'text', `Enregistrement : ${fmt(s.recording.t)} s`);
      this.set($('#rec i'), 'transform', `scaleX(${(s.recording.t / MAX_RECORDING).toFixed(3)})`);
    }
    this.focus(s);
    this.keys(s);
    // les deux dessins alternent d'une image à l'autre
    if (this.tick++ % 2) this.drawScope(s, hot);
    else this.drawScore(s);
  }

  focus(s) {
    const p = s.planets[s.selected];
    const d = p.def;
    const box = $('#focus');
    const pct = (o) => `${(((o - d.min) / (d.max - d.min)) * 100).toFixed(1)}%`;
    this.set(box, '--c', d.color);
    this.set($('b', box), 'text', d.name);
    this.set($('.rate', box), 'text', `temps ×${fmt(p.rate, 2)}`);
    this.set($('i', box), 'left', pct(p.orbit));
    const b = s.stage?.bands[s.selected];
    this.set($('em', box), 'hidden', !b);
    if (b) { this.set($('em', box), 'left', pct(b[0])); this.set($('em', box), 'right', `calc(100% - ${pct(b[1])})`); }
    const e = s.echoes[s.selected];
    this.set($('p', box), 'text', p.shadow ? 'Une ombre rôde ici'
      : e ? `Écho : boucle de ${fmt(e.period(p.rate))} s`
        : s.here === s.selected ? 'Tu es ici, sans écho' : 'Aucun écho');
  }

  /** Seulement les touches utiles à cet instant. */
  keys(s) {
    const k = [];
    if (s.here >= 0) {
      if (s.recording) k.push(['E', 'frapper'], ['R', 'terminer']);
      else {
        if (s.near) k.push(['E', 'frapper']);
        if (!s.jammed) k.push(['R', 'enregistrer']);
        k.push([`1 à ${s.planets.length}`, 'choisir']);
        if (s.selected !== s.here) k.push(['F', `vers ${s.planets[s.selected].def.name}`]);
        k.push(['Molette', 'orbite']);
        if (s.echoes.some(Boolean)) k.push(['T', 'relancer']);
        if (s.echoes[s.selected]) k.push(['X', 'effacer l’écho']);
        k.push(['G', s.tip ? 'cacher le guide' : 'guide']);
      }
    }
    this.set($('#keys'), 'html', k.map(([a, b]) => `<span><kbd>${a}</kbd>${b}</span>`).join(''));
  }

  guide(g) {
    const el = $('#guide');
    this.set(el, 'hidden', !g);
    if (!g) return;
    const [n, total, title] = g.phase;
    this.set($('.phase', el), 'text', total ? `Étape ${n} sur ${total} : ${title}` : title);
    this.set($('kbd', el), 'text', g.keys.join(' + '));
    this.set($('.say', el), 'text', g.text);
    const waiting = g.wait !== undefined;
    this.set($('.count', el), 'text', waiting ? fmt(Math.max(0, g.wait)) : '');
    this.set(el, '.wait', waiting);
    this.set(el, '.now', Boolean(g.now));
  }

  cue(c) {
    const el = $('#cue');
    this.set(el, 'hidden', !c);
    if (!c) return;
    el.style.left = `${c.x * 100}%`;
    el.style.top = `${c.y * 100}%`;
    $('i', el).style.transform = `scale(${1 + Math.max(0, c.t) * 1.25})`;
    $('i', el).style.opacity = Math.min(1, (2.2 - c.t) * 1.6);
    this.set(el, '.now', c.t <= 0.25);
  }

  /** Planétaire : vue du dessus, le trou noir au centre. */
  drawScope(s, hot) {
    const { g, w } = fit(this.scope);
    const c = w / 2;
    const R = c - 15;
    const far = (o) => (o / this.max) ** 0.72 * (R - 12);
    // l'anneau extérieur se remplit quand le trou noir approche d'une planète
    const ring = (from, to, color, width) => {
      g.beginPath();
      g.arc(c, c, R, -TAU / 4 + from * TAU, -TAU / 4 + to * TAU);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    };
    ring(0, 1, 'rgba(255,255,255,.2)', 1);
    ring(0, Math.max(0.004, s.danger), hot ? '#ff5038' : '#ffa04d', 5);
    g.fillStyle = 'rgba(255,255,255,.4)';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      const l = i % 5 ? 2 : 5;
      g.save();
      g.translate(c, c);
      g.rotate(a);
      g.fillRect(R - 5 - l, -0.5, l, 1);
      g.restore();
    }
    const hole = far(s.radius);
    const glow = g.createRadialGradient(c, c, hole * 0.8, c, c, hole * 2);
    glow.addColorStop(0, hot ? 'rgba(255,70,40,.95)' : 'rgba(255,165,80,.85)');
    glow.addColorStop(1, 'rgba(255,120,50,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(c, c, hole * 2, 0, TAU);
    g.fill();
    g.fillStyle = '#04030a';
    g.beginPath();
    g.arc(c, c, hole, 0, TAU);
    g.fill();
    if (hot) {
      g.fillStyle = '#ffb3a4';
      g.font = `500 12px ${FONT}`;
      g.textAlign = 'center';
      g.fillText('!', c, c);
    }

    s.planets.forEach((p, i) => {
      const az = (p.def.azimuth * Math.PI) / 180;
      const cos = Math.cos(az);
      const sin = Math.sin(az);
      const sel = s.selected === i;
      const need = !s.stage || s.stage.required.includes(i);
      const r = far(p.orbit);
      g.globalAlpha = need ? 1 : 0.45;
      g.strokeStyle = p.def.color;
      g.lineWidth = 1;
      g.globalAlpha *= sel ? 0.75 : 0.28;
      g.beginPath();
      g.arc(c, c, r, 0, TAU);
      g.stroke();
      g.globalAlpha = need ? 1 : 0.45;
      const b = s.stage?.bands[i];
      if (b) {
        const lo = far(b[0]);
        const hi = far(b[1]);
        g.strokeStyle = 'rgba(255,197,107,.75)';
        g.lineWidth = hi - lo;
        g.beginPath();
        g.arc(c, c, (lo + hi) / 2, az - 0.42, az + 0.42);
        g.stroke();
      }
      // rail : la course possible de la planète
      g.strokeStyle = 'rgba(255,255,255,.45)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(c + cos * far(p.def.min), c + sin * far(p.def.min));
      g.lineTo(c + cos * far(p.def.max), c + sin * far(p.def.max));
      g.stroke();

      const x = c + cos * r;
      const y = c + sin * r;
      const size = sel ? 9.5 : 7.5;
      g.fillStyle = p.def.color;
      g.beginPath();
      g.arc(x, y, size, 0, TAU);
      g.fill();
      g.fillStyle = '#0b0712';
      g.font = `700 12px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(i + 1, x, y + 0.5);
      const e = s.echoes[i];
      if (e) { // progression de la boucle
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, size + 3.5, -TAU / 4, -TAU / 4 + (e.phase / e.duration) * TAU);
        g.stroke();
      }
      if (p.shadow) {
        g.strokeStyle = '#ff3b3b';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(x, y, size + 5, 0, TAU);
        g.stroke();
      }
      if (s.here === i) { // toi
        const k = size + 9;
        g.fillStyle = '#fff';
        g.beginPath();
        g.moveTo(x, y - k + 4);
        g.lineTo(x - 5, y - k - 4);
        g.lineTo(x + 5, y - k - 4);
        g.fill();
      }
    });
    g.globalAlpha = 1;
    g.textAlign = 'left';
  }

  /** Partition : chaque frappe est une note qui avance vers la ligne de jeu. */
  drawScore(s) {
    const { g, w, h } = fit(this.score);
    const x0 = 118;
    const x1 = w - 58;
    const X = (t) => x0 + (t / SPAN) * (x1 - x0);
    const need = s.stage?.required ?? [];
    const rows = s.planets.map((_, i) => (s.echoes[i] ? strikeTimes(s, [i], SPAN)[0] : []));
    const Y = (i) => 2 + ROW * (i + 0.5);

    g.fillStyle = 'rgba(255,255,255,.13)';
    for (let t = 2; t < SPAN; t += 2) g.fillRect(X(t), 2, 1, h - 4);

    const live = need.filter((i) => rows[i].length);
    if (live.length > 1) {
      const top = Y(Math.min(...live));
      const bottom = Y(Math.max(...live));
      const spread = this.level.rules.window;
      for (const t of meetings(live.map((i) => rows[i]), spread)) {
        if (t < 0) continue;
        const width = Math.max(8, X(spread) - x0);
        const f = g.createLinearGradient(X(t) - 4, 0, X(t) + width, 0);
        f.addColorStop(0, 'rgba(255,197,107,.62)');
        f.addColorStop(1, 'rgba(255,197,107,.1)');
        g.fillStyle = f;
        g.fillRect(X(t) - 4, top - 11, width + 4, bottom - top + 22);
      }
    }

    s.planets.forEach((p, i) => {
      const y = Y(i);
      const on = need.includes(i) || !s.stage;
      const e = s.echoes[i];
      g.globalAlpha = on ? 1 : 0.42;
      g.fillStyle = p.def.color;
      g.beginPath();
      g.arc(10, y, 9, 0, TAU);
      g.fill();
      g.fillStyle = '#0b0712';
      g.font = `700 12px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(i + 1, 10, y + 0.5);
      g.textAlign = 'left';
      g.font = `${s.selected === i ? 600 : 400} 14px ${FONT}`;
      g.fillStyle = s.selected === i ? '#fff' : '#d9d4de';
      g.fillText(p.def.name, 27, y + 0.5);
      if (s.here === i) {
        g.fillStyle = '#ffc56b';
        g.font = `400 12px ${FONT}`;
        g.fillText('toi', 86, y + 0.5);
      }
      g.fillStyle = 'rgba(255,255,255,.3)';
      g.fillRect(x0, y, x1 - x0, 1);
      if (rows[i].length) {
        g.fillStyle = p.def.color;
        for (const t of rows[i]) {
          const past = t < 0;
          const k = past ? 6 + t * -12 : t < 1 ? 9 - t * 2 : 7;
          g.globalAlpha = (on ? 1 : 0.42) * (past ? Math.max(0, 1 + t * 2.2) : 1);
          const x = past ? x0 : X(t);
          g.beginPath();
          g.moveTo(x, y - k * 1.25);
          g.lineTo(x + k * 0.72, y);
          g.lineTo(x, y + k * 1.25);
          g.lineTo(x - k * 0.72, y);
          g.fill();
        }
        g.globalAlpha = on ? 1 : 0.42;
      } else {
        const text = !on ? 'dort encore' : s.here === i ? 'à toi de frapper' : e ? 'écho sans frappe' : 'pas d’écho';
        g.font = `400 13px ${FONT}`;
        const tw = g.measureText(text).width;
        g.clearRect(x0 + 9, y - 2, tw + 10, 4);
        g.fillStyle = '#c4bfca';
        g.fillText(text, x0 + 14, y + 0.5);
      }
      // durée de boucle : ce qu'il faut égaliser pour enchaîner les accords
      g.textAlign = 'right';
      g.font = `400 13px ${FONT}`;
      g.fillStyle = '#e9e4ec';
      if (e) g.fillText(`${fmt(e.period(p.rate))} s`, w - 2, y + 0.5);
      g.textAlign = 'left';
    });
    g.globalAlpha = 1;
    g.fillStyle = '#fff';
    g.fillRect(x0 - 1, 0, 2, h);
  }
}
