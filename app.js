(function () {
  const { lessons, esc } = window.TOYBOX;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  const state = { lesson: lessons[0], params: {}, steps: [], i: 0, playing: false, timer: null };
  lessons.forEach((l) => { state.params[l.id] = Object.fromEntries(l.params.map((p) => [p.key, p.value])); });

  /* ---------- keyed reconcile helper (keeps elements alive so CSS transitions animate) ---------- */
  function reconcile(container, items, keyOf, create, update) {
    const existing = new Map([...container.children].filter((c) => c.dataset.key && !c.classList.contains('leaving')).map((c) => [c.dataset.key, c]));
    const keep = new Set();
    items.forEach((it, idx) => {
      const k = String(keyOf(it, idx));
      keep.add(k);
      let node = existing.get(k);
      if (!node) {
        node = create(it, idx); node.dataset.key = k; node.classList.add('entering');
        container.appendChild(node);
        void node.offsetWidth; node.classList.remove('entering');
      }
      update(node, it, idx);
    });
    existing.forEach((node, k) => {
      if (!keep.has(k)) { node.classList.add('leaving'); setTimeout(() => node.remove(), 380); }
    });
  }

  /* ---------- syntax highlight ---------- */
  function hl(line) {
    const re = /(#.*$)|(f?"[^"]*")|(@\w+)|\b(def|return|if|nonlocal|else|lambda)\b|\b(\d+)\b|\b(print)\b/g;
    let out = '', last = 0, m;
    while ((m = re.exec(line))) {
      out += esc(line.slice(last, m.index));
      const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'd' : m[4] ? 'k' : m[5] ? 'n' : 'b';
      out += `<span class="t-${cls}">${esc(m[0])}</span>`;
      last = re.lastIndex;
    }
    return out + esc(line.slice(last));
  }

  /* ---------- value rendering ---------- */
  function fnName(step, id) { const f = step.heap.find((h) => h.id === id); return f ? f.name : id; }
  function valHTML(step, val, inCell) {
    if (!val) return '<span class="v-none">—</span>';
    if (val.cell) {
      return `<span class="v-cell" title="${val.cell}"><span class="cellbadge">cell</span>${valHTML(step, step.cells[val.cell], true)}</span>`;
    }
    if (val.raw != null) return `<span class="v-raw">${esc(val.raw)}</span>`;
    if (val.ref) return `<span class="v-ref" data-ref="${val.ref}">ƒ ${esc(fnName(step, val.ref))}</span>`;
    const v = val.v;
    return typeof v === 'string' ? `<span class="v-str">'${esc(v)}'</span>` : `<span class="v-num">${esc(v)}</span>`;
  }
  const valKey = (step, val) => (val ? (val.cell ? 'c:' + JSON.stringify(step.cells[val.cell]) : JSON.stringify(val)) : '');

  /* ================= TOY SCENES ================= */
  const DOLL_COLORS = ['#c8402a', '#e09b2d', '#2f8a7e', '#4a64b0', '#8a55a0', '#c8402a'];
  function dollSVG(color) {
    return `<svg viewBox="0 -40 100 186" class="doll-svg" aria-hidden="true">
      <ellipse class="doll-hollow" cx="50" cy="72" rx="31" ry="6.5" fill="#3b2b22"/>
      <g class="doll-bottom">
        <path d="M18 72 Q11 112 26 134 Q50 147 74 134 Q89 112 82 72 Z" fill="${color}"/>
        <path d="M24 76 H76" stroke="#fff" stroke-opacity=".55" stroke-width="2.5"/>
        <circle cx="50" cy="104" r="11" fill="#fff" fill-opacity=".85"/>
        <circle cx="50" cy="104" r="5" fill="${color}"/>
        <circle cx="38" cy="98" r="3" fill="#fff" fill-opacity=".6"/><circle cx="62" cy="98" r="3" fill="#fff" fill-opacity=".6"/>
      </g>
      <g class="doll-top">
        <path d="M18 72 Q15 50 31 42 Q21 26 33 13 Q50 -2 67 13 Q79 26 69 42 Q85 50 82 72 Z" fill="${color}"/>
        <circle cx="50" cy="29" r="15" fill="#f6dcc2"/>
        <path d="M35 27 Q38 13 50 13 Q62 13 65 27 Q58 19 50 19 Q42 19 35 27Z" fill="#3b2b22"/>
        <circle cx="44.5" cy="29" r="1.9" fill="#2a241f"/><circle cx="55.5" cy="29" r="1.9" fill="#2a241f"/>
        <circle cx="41" cy="35" r="2.8" fill="#e98a7a" fill-opacity=".8"/><circle cx="59" cy="35" r="2.8" fill="#e98a7a" fill-opacity=".8"/>
        <path d="M46.5 37 Q50 40 53.5 37" stroke="#a5452f" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        <path d="M24 66 H76" stroke="#fff" stroke-opacity=".55" stroke-width="2.5"/>
      </g>
    </svg>`;
  }

  const scenes = {
    recursion: {
      mount(stage) {
        stage.innerHTML = `<div class="dolls-wrap"><div class="dolls" id="dolls"></div>
          <div class="final-note" id="finalNote"></div></div>
          <div class="stage-legend"><span><i class="lg open"></i>open, waiting on the doll inside</span><span><i class="lg active"></i>running now</span><span><i class="lg base"></i>base case (solid)</span></div>`;
      },
      update(step) {
        const toy = step.toy, box = $('#dolls');
        const dolls = toy.final ? [{ n: toy.final.n, open: false, result: toy.final.res, final: true }] : toy.dolls;
        reconcile(box, dolls, (d, i) => (d.final ? 'final' : i), (d, i) => {
          const node = el('div', 'doll');
          node.innerHTML = `<div class="doll-note"></div>${dollSVG(DOLL_COLORS[i % DOLL_COLORS.length])}<div class="doll-label"></div>`;
          return node;
        }, (node, d, i) => {
          const scale = Math.pow(0.8, d.final ? 0 : i);
          node.style.setProperty('--s', scale);
          node.classList.toggle('open', !!d.open);
          node.classList.toggle('active', !d.final && toy.active === i);
          node.classList.toggle('base', !!d.base);
          node.classList.toggle('final', !!d.final);
          $('.doll-label', node).innerHTML = `n=${d.n}${d.base ? '<small>base case</small>' : ''}`;
          const note = $('.doll-note', node);
          let txt = '';
          if (d.final) txt = `factorial(${d.n}) = ${d.result}`;
          else if (d.result != null) txt = `returns ${d.result}`;
          else if (d.got != null) txt = `got ${d.got} from inside`;
          else if (step.ret && d.base) txt = 'returns 1';
          else if (d.open) txt = `waiting for factorial(${d.n - 1})`;
          note.textContent = txt;
          note.classList.toggle('show', !!txt);
          note.classList.toggle('waiting', !!d.open && d.result == null && d.got == null);
        });
        $('#finalNote').textContent = '';
      },
    },

    closures: {
      mount(stage) {
        stage.innerHTML = `<div class="cl-scene">
          <div class="workshop" id="workshop">
            <svg viewBox="0 0 120 100" aria-hidden="true"><path d="M10 45 60 10l50 35v50H10z" fill="#efe2cc" stroke="#2a241f" stroke-width="3" stroke-linejoin="round"/><rect x="48" y="60" width="24" height="35" rx="3" fill="#c8402a"/><rect x="20" y="55" width="18" height="16" rx="2" fill="#fffbf3" stroke="#2a241f" stroke-width="2"/><rect x="82" y="55" width="18" height="16" rx="2" fill="#fffbf3" stroke="#2a241f" stroke-width="2"/></svg>
            <div class="ws-label">make_counter frame</div>
            <div class="ws-state" id="wsState"></div>
          </div>
          <div class="arrow-go" id="arrowGo">→</div>
          <div class="buddy" id="buddy">
            <div class="bubble" id="bubble"></div>
            <div class="buddy-body">
              <svg viewBox="0 0 120 150" class="buddy-svg" aria-hidden="true">
                <rect x="30" y="30" width="60" height="58" rx="18" fill="#2f8a7e" stroke="#2a241f" stroke-width="3"/>
                <circle cx="48" cy="56" r="6" fill="#fffbf3"/><circle cx="72" cy="56" r="6" fill="#fffbf3"/>
                <circle cx="49" cy="57" r="3" fill="#2a241f"/><circle cx="73" cy="57" r="3" fill="#2a241f"/>
                <path d="M50 72 Q60 79 70 72" stroke="#2a241f" stroke-width="3" fill="none" stroke-linecap="round"/>
                <path d="M60 30 V16" stroke="#2a241f" stroke-width="3"/><circle cx="60" cy="13" r="5" fill="#e09b2d" stroke="#2a241f" stroke-width="2.5"/>
                <rect x="40" y="88" width="40" height="34" rx="10" fill="#2f8a7e" stroke="#2a241f" stroke-width="3"/>
                <path d="M46 122v16M74 122v16" stroke="#2a241f" stroke-width="5" stroke-linecap="round"/>
                <path d="M40 98 Q26 100 24 112M80 98 Q96 96 102 84" stroke="#2a241f" stroke-width="4" fill="none" stroke-linecap="round"/>
              </svg>
              <div class="pack" id="pack">
                <div class="pack-flap"></div>
                <div class="pack-title">__closure__</div>
                <div class="pack-items" id="packItems"></div>
              </div>
            </div>
            <div class="nametag" id="nametag">ƒ increment</div>
          </div>
        </div>
        <div class="call-log" id="callLog"></div>`;
      },
      update(step) {
        const toy = step.toy;
        const ws = $('#workshop');
        ws.className = 'workshop ' + (toy.house || 'none');
        $('#wsState').textContent = toy.house === 'active' ? 'running…' : toy.house === 'gone' ? 'frame popped' : '';
        $('#arrowGo').classList.toggle('show', !!toy.kid && toy.house === 'active');
        const buddy = $('#buddy');
        buddy.classList.toggle('show', !!toy.kid);
        buddy.classList.toggle('using', !!toy.using);
        $('#pack').classList.toggle('open', !!toy.packOpen || !!toy.using);
        $('#nametag').innerHTML = toy.bound ? '<b>tally</b> → ƒ increment' : 'ƒ increment';
        const inc = step.heap.find((h) => h.name === 'increment');
        const items = inc ? Object.entries(inc.closure) : [];
        reconcile($('#packItems'), items, ([k]) => k, () => el('div', 'tag-item'), (node, [k, v]) => {
          const val = step.cells[v.cell];
          const prev = node.dataset.val;
          node.innerHTML = `<span>${esc(k)}</span><b>${esc(val.v)}</b>`;
          if (prev != null && prev !== String(val.v)) { node.classList.remove('bump'); void node.offsetWidth; node.classList.add('bump'); }
          node.dataset.val = String(val.v);
        });
        const b = $('#bubble');
        b.textContent = toy.bubble != null ? `${toy.bubble}!` : '';
        b.classList.toggle('show', toy.bubble != null);
        reconcile($('#callLog'), toy.log, (x, i) => i, () => el('span', 'log-chip'), (n, x) => { n.textContent = x; });
      },
    },

    currying: {
      mount(stage) {
        stage.innerHTML = `<div class="kits-label">Kits in memory (function objects)</div><div class="kits" id="kits"></div>
        <div class="kits-label">Finished toys</div><div class="built" id="built"><div class="built-empty">Nothing built yet. Fill all three slots first.</div></div>`;
      },
      update(step) {
        const toy = step.toy;
        const names = {}; Object.entries(step.frames[0].locals).forEach(([k, v]) => { if (v.ref) (names[v.ref] = names[v.ref] || []).push(k); });
        reconcile($('#kits'), toy.kits, (k) => k.fid, () => el('div', 'kit'), (node, k) => {
          const slot = (key) => {
            const val = k.filled[key] || (toy.active === k.fid && toy.building && key === 'size' ? toy.building : null);
            const isArg = k.label === { kind: 'make_toy', color: 'paint', size: 'size_up' }[key];
            return `<div class="slot ${val ? 'full' : ''} ${isArg ? 'arg' : ''} sl-${key}"><small>${key}</small><b>${val ? esc(val) : isArg ? 'next ←' : '?'}</b></div>`;
          };
          const filled = Object.keys(k.filled).length;
          node.classList.toggle('active', toy.active === k.fid);
          node.innerHTML = `<div class="kit-head"><span>ƒ ${esc(k.label)}</span><em>${filled}/3 parts</em></div>
            <div class="slots">${slot('kind')}${slot('color')}${slot('size')}</div>
            <div class="kit-names">${(names[k.fid] || []).map((n) => `<span class="nm">${esc(n)}</span>`).join('') || '<span class="nm ghost">unnamed</span>'}</div>`;
        });
        const built = $('#built');
        const empty = $('.built-empty', built);
        if (empty) empty.style.display = toy.built.length ? 'none' : '';
        reconcile(built, toy.built, (x, i) => i, () => el('div', 'toy'), (node, x) => {
          node.innerHTML = toySVG(x) + `<div class="toy-cap">${esc(x.size)} ${esc(x.color)} ${esc(x.kind)}</div>`;
        });
      },
    },

    decorators: {
      mount(stage) {
        stage.innerHTML = `<div class="gift-scene"><div class="gift-table" id="giftTable"></div><div class="gift-side" id="giftSide"></div></div>`;
        this.sig = null;
      },
      update(step) {
        const toy = step.toy, table = $('#giftTable');
        const sig = toy.layers.map((l) => l.k).join('|') + '#' + toy.core;
        if (sig !== this.sig) {
          const prevCount = this.sig ? this.sig.split('#')[0].split('|').filter(Boolean).length : 0;
          this.sig = sig;
          let html = `<div class="gift-core"><svg viewBox="0 0 60 60" aria-hidden="true"><rect x="8" y="20" width="44" height="34" rx="4" fill="#e09b2d" stroke="#2a241f" stroke-width="2.5"/><rect x="4" y="14" width="52" height="10" rx="3" fill="#c8402a" stroke="#2a241f" stroke-width="2.5"/><path d="M30 14v40" stroke="#2a241f" stroke-width="2.5"/></svg><span class="core-name">greet</span><span class="core-card"></span></div>`;
          toy.layers.forEach((l, i) => {
            const isNew = i >= prevCount;
            html = `<div class="layer layer-${l.k} ${isNew ? 'wrap-in' : ''}" data-i="${i}">${l.k === 'ribbon' ? '<span class="bow" aria-hidden="true"></span>' : ''}<span class="layer-name">${l.k}_wrapper</span><span class="layer-card"></span>${html}</div>`;
          });
          table.innerHTML = toy.core === 'idle' ? '<div class="gift-empty">The wrapping table is empty</div>' : html;
        }
        table.querySelectorAll('.layer').forEach((n) => {
          const l = toy.layers[+n.dataset.i];
          n.classList.toggle('open', l.state === 'open');
          n.classList.toggle('done', l.state === 'done');
          const card = n.querySelector(':scope > .layer-card');
          card.textContent = l.result ? `"${l.result}"` : '';
          card.classList.toggle('show', !!l.result);
        });
        const core = $('.gift-core', table);
        if (core) {
          core.classList.toggle('open', toy.core === 'open');
          const c = $('.core-card', core); c.textContent = toy.coreResult ? `"${toy.coreResult}"` : ''; c.classList.toggle('show', !!toy.coreResult);
        }
        const side = $('#giftSide');
        const order = toy.layers.slice().reverse().map((l) => `${l.k}(`).join('');
        side.innerHTML = toy.layers.length
          ? `<div class="eq"><small>The decorators amount to</small><code>greet = ${order}greet${')'.repeat(toy.layers.length)}</code></div>`
          : `<div class="eq"><small>No wrapping yet</small><code>greet = greet</code></div>`;
        if (toy.phase !== 'define') side.innerHTML += `<div class="eq"><small>Calling it runs</small><code>${toy.layers.length ? toy.layers.slice().reverse().map((l) => l.k + '_wrapper').join(' → ') + ' → ' : ''}greet</code></div>`;
      },
    },
    lambdas: {
      mount(stage) {
        stage.innerHTML = `<div class="kits-label">Gadgets in memory (function objects)</div><div class="gadgets" id="gadgets"></div>
        <div class="kits-label">Conveyor belt</div><div class="belt" id="belt"><div class="belt-empty">The belt is empty. Step forward to load the toys.</div></div>`;
      },
      update(step) {
        const toy = step.toy;
        const names = {}; Object.entries(step.frames[0].locals).forEach(([k, v]) => { if (v.ref) (names[v.ref] = names[v.ref] || []).push(k); });
        reconcile($('#gadgets'), toy.gadgets, (g) => g.fid, () => el('div', 'gadget'), (node, g) => {
          const nm = names[g.fid] || [];
          const isSq = g.src.startsWith('lambda x');
          let io = '';
          if (isSq && toy.sq) io = `<div class="gadget-io"><span class="io-in">in: ${esc(toy.sq.x)}</span><span class="io-arrow">→</span><span class="io-out ${toy.sq.out != null ? 'show' : ''}">out: ${toy.sq.out != null ? esc(toy.sq.out) : '…'}</span></div>`;
          node.classList.toggle('active', toy.active === g.fid);
          node.innerHTML = `${nm.length ? nm.map((n) => `<span class="sticky">${esc(n)}</span>`).join('') : '<span class="sticky ghost">no name</span>'}
            <div class="gadget-head"><span class="engrave">ƒ &lt;lambda&gt;</span><em>${esc(g.job)}</em></div>
            <code class="gadget-src">${esc(g.src)}</code>${io}`;
        });
        const belt = $('#belt');
        const empty = $('.belt-empty', belt);
        if (empty) empty.style.display = toy.belt.length ? 'none' : '';
        reconcile(belt, toy.belt, (b) => b.name, () => el('div', 'btoy'), (node, b) => {
          node.style.order = toy.sorted ? b.rank : b.i;
          node.classList.toggle('active', toy.activeToy === b.i);
          node.classList.toggle('sorted', !!toy.sorted);
          node.innerHTML = `<div class="stamp ${b.key != null ? 'show' : ''}">key ${b.key != null ? esc(b.key) : ''}</div>${toySVG({ kind: b.name, color: b.color, size: 'mini' })}
            <div class="toy-cap">${esc(b.name)} · ${esc(b.price)}</div>${toy.sorted ? `<div class="rank">#${b.rank + 1}</div>` : ''}`;
        });
      },
    },
  };

  const TOY_COLORS = { red: '#c8402a', blue: '#4a64b0', yellow: '#e0b02d', green: '#3f8a4f', purple: '#8a55a0' };
  const TOY_SIZE = { tiny: 0.6, mini: 0.75, big: 1.05, giant: 1.25 };
  function toySVG({ kind, color, size }) {
    const c = TOY_COLORS[color] || '#c8402a', s = TOY_SIZE[size] || 1, k = '#2a241f';
    const shapes = {
      train: `<rect x="10" y="34" width="56" height="26" rx="4" fill="${c}" stroke="${k}" stroke-width="3"/><rect x="46" y="16" width="20" height="20" rx="3" fill="${c}" stroke="${k}" stroke-width="3"/><rect x="18" y="22" width="9" height="13" fill="${k}"/><circle cx="24" cy="64" r="8" fill="#fffbf3" stroke="${k}" stroke-width="3"/><circle cx="52" cy="64" r="8" fill="#fffbf3" stroke="${k}" stroke-width="3"/>`,
      duck: `<ellipse cx="38" cy="54" rx="26" ry="16" fill="${c}" stroke="${k}" stroke-width="3"/><circle cx="56" cy="30" r="13" fill="${c}" stroke="${k}" stroke-width="3"/><path d="M67 28 L80 32 L67 36Z" fill="#e09b2d" stroke="${k}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="58" cy="27" r="2.5" fill="${k}"/><path d="M22 52 Q34 62 46 52" stroke="${k}" stroke-width="2.5" fill="none"/>`,
      robot: `<rect x="22" y="12" width="36" height="26" rx="6" fill="${c}" stroke="${k}" stroke-width="3"/><circle cx="33" cy="25" r="4" fill="#fffbf3"/><circle cx="47" cy="25" r="4" fill="#fffbf3"/><path d="M40 12V4" stroke="${k}" stroke-width="3"/><rect x="16" y="40" width="48" height="30" rx="6" fill="${c}" stroke="${k}" stroke-width="3"/><rect x="32" y="48" width="16" height="10" rx="2" fill="#fffbf3" stroke="${k}" stroke-width="2"/>`,
      bear: `<circle cx="20" cy="22" r="9" fill="${c}" stroke="${k}" stroke-width="3"/><circle cx="60" cy="22" r="9" fill="${c}" stroke="${k}" stroke-width="3"/><circle cx="40" cy="42" r="26" fill="${c}" stroke="${k}" stroke-width="3"/><ellipse cx="40" cy="52" rx="11" ry="8" fill="#f6dcc2" stroke="${k}" stroke-width="2"/><circle cx="40" cy="49" r="3" fill="${k}"/><circle cx="31" cy="36" r="3" fill="${k}"/><circle cx="49" cy="36" r="3" fill="${k}"/>`,
    };
    return `<svg viewBox="0 0 84 76" class="toy-svg" style="--ts:${s}" aria-hidden="true">${shapes[kind] || shapes.train}</svg>`;
  }

  /* ================= APP ================= */
  function buildTabs() {
    const tabs = $('#tabs');
    lessons.forEach((l) => {
      const b = el('button', 'tab', `<span>${l.title}</span><small>${l.toyName}</small>`);
      b.setAttribute('role', 'tab'); b.dataset.id = l.id;
      b.addEventListener('click', () => selectLesson(l.id));
      tabs.appendChild(b);
    });
  }

  function buildParams() {
    const form = $('#params'); form.innerHTML = '';
    const L = state.lesson, P = state.params[L.id];
    L.params.forEach((p) => {
      const wrap = el('label', 'param param-' + p.type);
      const id = `p-${L.id}-${p.key}`;
      wrap.htmlFor = id;
      let input;
      if (p.type === 'range') {
        wrap.innerHTML = `<span class="pl">${p.label}</span><span class="pv" id="${id}-v">${P[p.key]}</span>`;
        input = el('input'); input.type = 'range'; input.min = p.min; input.max = p.max; input.value = P[p.key];
        input.addEventListener('input', () => { $(`#${id}-v`).textContent = input.value; P[p.key] = +input.value; regen(); });
      } else if (p.type === 'select') {
        wrap.innerHTML = `<span class="pl">${p.label}</span>`;
        input = el('select'); p.options.forEach((o) => { const op = el('option', null, o); op.value = o; input.appendChild(op); });
        input.value = P[p.key];
        input.addEventListener('change', () => { P[p.key] = input.value; regen(); });
      } else if (p.type === 'text') {
        wrap.innerHTML = `<span class="pl">${p.label}</span>`;
        input = el('input'); input.type = 'text'; input.maxLength = 12; input.value = P[p.key];
        input.addEventListener('input', () => { P[p.key] = input.value; regen(); });
      } else if (p.type === 'check') {
        input = el('input'); input.type = 'checkbox'; input.checked = P[p.key];
        input.addEventListener('change', () => { P[p.key] = input.checked; regen(); });
        wrap.appendChild(input);
        wrap.insertAdjacentHTML('beforeend', `<span class="pl mono">${p.label}</span>`);
      }
      input.id = id;
      if (p.type !== 'check') wrap.appendChild(input);
      form.appendChild(wrap);
    });
    form.onsubmit = (e) => e.preventDefault();
  }

  function selectLesson(id) {
    stop();
    state.lesson = lessons.find((l) => l.id === id);
    document.querySelectorAll('.tab').forEach((t) => { const on = t.dataset.id === id; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    document.body.dataset.lesson = id;
    $('#stageTitle').textContent = state.lesson.stageTitle;
    $('#stageAnalogy').textContent = state.lesson.toyName + ' = ' + state.lesson.title.toLowerCase();
    $('#bigIdea').innerHTML = `<b>Big idea.</b> ${esc(state.lesson.bigIdea)}`;
    buildParams();
    scenes[id].mount($('#stage'));
    regen();
  }

  function regen() {
    stop();
    const L = state.lesson, P = state.params[L.id];
    state.code = L.code(P);
    state.steps = L.gen(P);
    state.i = 0;
    const codeEl = $('#code');
    codeEl.innerHTML = state.code.map(([tag, text], i) => `<li data-tag="${tag}" data-n="${i + 1}"><span class="ln">${i + 1}</span><span class="src">${hl(text) || '&nbsp;'}</span><span class="marker"></span></li>`).join('');
    scenes[L.id].mount($('#stage'));
    $('#scrub').max = state.steps.length - 1;
    render(true);
  }

  function lineOf(tag) { return state.code.findIndex(([t]) => t === tag) + 1; }

  function render(noFlash) {
    const step = state.steps[state.i];
    const prev = !noFlash && state.i > 0 ? state.steps[state.i - 1] : null;
    // code
    const cur = lineOf(step.tag);
    const paused = new Map();
    step.frames.slice(0, -1).forEach((f) => { if (f.tag) paused.set(lineOf(f.tag), f.name); });
    document.querySelectorAll('#code li').forEach((li) => {
      const n = +li.dataset.n;
      li.classList.toggle('cur', n === cur);
      li.classList.toggle('paused', paused.has(n) && n !== cur);
      $('.marker', li).textContent = n === cur ? (step.done ? 'done' : 'running') : paused.has(n) ? 'paused' : '';
    });
    const curLi = $('#code li.cur');
    if (curLi) {
      const box = $('#code');
      const top = curLi.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = top - 60;
    }
    $('#lineInfo').textContent = `line ${cur} · ${step.done ? 'done' : 'running'}`;

    // narration
    $('#narrPy').textContent = step.py;
    $('#narrToy').textContent = step.toyText;
    $('#stepCount').textContent = `${state.i + 1} / ${state.steps.length}`;
    $('#scrub').value = state.i;
    $('#btnPrev').disabled = state.i === 0;
    $('#btnReset').disabled = state.i === 0;
    $('#btnNext').disabled = state.i === state.steps.length - 1;
    $('#btnEnd').disabled = state.i === state.steps.length - 1;

    renderStack(step, prev);
    renderHeap(step, prev);
    $('#output').innerHTML = step.out.length ? step.out.map((o, i) => `<span class="${prev && i >= prev.out.length ? 'newout' : ''}">${esc(o)}</span>`).join('\n') : '<span class="empty">Nothing printed yet</span>';

    scenes[state.lesson.id].update(step);
  }

  function renderStack(step, prev) {
    const box = $('#stack');
    const frames = step.frames.slice().reverse();
    reconcile(box, frames, (f) => f.id, () => el('div', 'frame'), (node, f, idx) => {
      const pf = prev && prev.frames.find((x) => x.id === f.id);
      const isTop = idx === 0;
      const ret = step.ret && step.ret.frame === f.id ? step.ret : null;
      const rows = Object.entries(f.locals).map(([k, v]) => {
        const changed = prev && (!pf || valKey(prev, pf.locals[k]) !== valKey(step, v));
        return `<div class="var ${changed ? 'flash' : ''}"><span class="vk">${esc(k)}</span><span class="vv">${valHTML(step, v)}</span></div>`;
      }).join('');
      node.classList.toggle('top', isTop);
      node.classList.toggle('module', f.id === 'F0');
      const line = f.tag ? lineOf(f.tag) : null;
      node.innerHTML = `<div class="frame-head"><span class="fname">${f.id === 'F0' ? 'global frame' : esc(f.name) + '()'}</span><span class="fmeta">${isTop ? (step.done ? 'finished' : 'running') : 'paused'}${line ? ' · line ' + line : ''}</span></div>
        <div class="vars">${rows || '<div class="var empty">no variables yet</div>'}</div>
        ${ret ? `<div class="retval">return ${ret.ref ? `<span class="v-ref">ƒ ${esc(fnName(step, ret.ref))}</span>` : `<b>${esc(ret.v)}</b>`}</div>` : ''}`;
    });
  }

  function renderHeap(step, prev) {
    const box = $('#heap');
    reconcile(box, step.heap, (h) => h.id, () => el('div', 'fobj'), (node, h) => {
      const names = Object.entries(step.frames[0].locals).filter(([, v]) => v.ref === h.id).map(([k]) => k);
      const running = step.frames.some((f) => f.fn === h.id);
      const cl = Object.entries(h.closure || {});
      const ph = prev && prev.heap.find((x) => x.id === h.id);
      const clRows = cl.map(([k, v]) => {
        const changed = ph && valKey(prev, ph.closure[k]) !== valKey(step, v);
        return `<div class="var ${changed ? 'flash' : ''}"><span class="vk">${esc(k)}</span><span class="vv">${valHTML(step, v)}</span></div>`;
      }).join('');
      node.classList.toggle('running', running);
      node.innerHTML = `<div class="fobj-head"><span class="fsig">ƒ ${esc(h.name)}(${h.params.join(', ')})</span>${h.kind ? `<span class="kind">${h.kind}</span>` : ''}</div>
        <div class="fobj-names">${names.length ? names.map((n) => `<span class="nm">${esc(n)}</span>`).join('') : '<span class="nm ghost">no global name</span>'}${running ? '<span class="nm run">running</span>' : ''}</div>
        ${cl.length ? `<div class="closure"><div class="closure-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V6a5 5 0 0 1 10 0v2M5 8h14v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/></svg>__closure__ backpack</div>${clRows}</div>` : ''}`;
    });
  }

  /* ---------- playback ---------- */
  function go(i) { state.i = Math.max(0, Math.min(state.steps.length - 1, i)); render(); }
  function play() {
    if (state.i >= state.steps.length - 1) { state.i = 0; render(true); }
    state.playing = true; document.body.classList.add('playing'); $('#playLabel').textContent = 'Pause';
    const tick = () => {
      if (state.i >= state.steps.length - 1) return stop();
      go(state.i + 1);
      state.timer = setTimeout(tick, +$('#speed').value);
    };
    state.timer = setTimeout(tick, 350);
  }
  function stop() { state.playing = false; clearTimeout(state.timer); document.body.classList.remove('playing'); $('#playLabel').textContent = 'Play'; }

  $('#btnPlay').addEventListener('click', () => (state.playing ? stop() : play()));
  $('#btnNext').addEventListener('click', () => { stop(); go(state.i + 1); });
  $('#btnPrev').addEventListener('click', () => { stop(); state.i = Math.max(0, state.i - 1); render(true); });
  $('#btnReset').addEventListener('click', () => { stop(); state.i = 0; render(true); });
  $('#btnEnd').addEventListener('click', () => { stop(); state.i = state.steps.length - 1; render(true); });
  $('#scrub').addEventListener('input', (e) => { stop(); state.i = +e.target.value; render(true); });
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input[type=text], select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stop(); go(state.i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stop(); state.i = Math.max(0, state.i - 1); render(true); }
    else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); state.playing ? stop() : play(); }
    else if (e.key === 'Home') { stop(); state.i = 0; render(true); }
    else if (e.key === 'End') { stop(); state.i = state.steps.length - 1; render(true); }
  });

  buildTabs();
  selectLesson(lessons[0].id);
})();
