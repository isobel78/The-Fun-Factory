/* Trace generators: each lesson replays real Python semantics into a list of snapshots. */
(function () {
  const V = (v) => ({ v });
  const R = (ref) => ({ ref });
  const C = (cell) => ({ cell });

  class Tracer {
    constructor() {
      this.steps = [];
      this.frames = [{ id: 'F0', name: '<module>', locals: {}, tag: null }];
      this.heap = [];
      this.cells = {};
      this.out = [];
      this.toy = {};
      this.fc = 0; this.hc = 0; this.cc = 0;
    }
    get G() { return this.frames[0].locals; }
    get top() { return this.frames[this.frames.length - 1]; }
    fn(name, params, closure = {}, meta = {}) {
      const id = 'fn' + (++this.hc);
      this.heap.push({ id, name, params, closure, ...meta });
      return id;
    }
    cell(val) { const id = 'cell' + (++this.cc); this.cells[id] = val; return id; }
    call(name, fn, locals = {}) {
      const f = { id: 'F' + (++this.fc), name, fn, locals, tag: null };
      this.frames.push(f);
      return f;
    }
    ret() { return this.frames.pop(); }
    snap(tag, py, toy, extra = {}) {
      this.top.tag = tag;
      this.steps.push(JSON.parse(JSON.stringify({
        tag, py, toyText: toy,
        frames: this.frames, heap: this.heap, cells: this.cells,
        out: this.out, toy: this.toy, ...extra,
      })));
    }
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clean = (s, fallback) => (String(s || '').replace(/[^A-Za-z ]/g, '').trim().slice(0, 12) || fallback);

  /* ---------------- RECURSION · nesting dolls ---------------- */
  const recursion = {
    id: 'recursion',
    title: 'Recursion',
    toyName: 'Nesting dolls',
    stageTitle: 'Russian nesting dolls',
    bigIdea: 'Recursion means a function calls itself on a smaller problem. Each call gets its own stack frame, like a doll that holds a smaller doll. The base case is the solid doll in the middle, where the calls stop and the answers travel back out.',
    params: [{ key: 'n', label: 'n (number of dolls)', type: 'range', min: 1, max: 6, value: 4 }],
    code: (p) => [
      ['def', 'def factorial(n):'],
      ['if', '    if n <= 1:'],
      ['base', '        return 1'],
      ['rec', '    result = n * factorial(n - 1)'],
      ['ret', '    return result'],
      ['', ''],
      ['call', `print(factorial(${p.n}))`],
    ],
    gen(p) {
      const n = +p.n;
      const t = new Tracer();
      t.toy = { dolls: [], total: n, final: null };
      const f = t.fn('factorial', ['n']);
      t.G.factorial = R(f);
      t.snap('def', 'The def statement builds a function object and binds the global name factorial to it. The body does not run yet.',
        'The doll maker sets out the instructions: "To open doll n, first open the doll inside it, doll n−1."');
      t.snap('call', `Python reaches print(factorial(${n})). Before it can print, it has to call factorial(${n}).`,
        `We pick up the biggest doll, labeled ${n}.`);
      const go = (k, d) => {
        const fr = t.call('factorial', f, { n: V(k) });
        t.toy.dolls.push({ n: k, open: false, result: null, got: null, base: k <= 1 });
        t.toy.active = d;
        if (k <= 1) {
          t.snap('if', `A new frame is pushed: factorial(n=${k}). The check ${k} <= 1 is True, so this is the base case.`,
            `Doll ${k} is solid wood with nothing inside, so we stop opening dolls.`);
          t.snap('base', 'return 1. This frame is finished and gets popped off the stack.',
            'The smallest doll hands back a note that says "1".', { ret: { v: 1, frame: fr.id } });
          t.ret(); t.toy.dolls.pop();
          return 1;
        }
        t.snap('if', `A new frame is pushed: factorial(n=${k}). The check ${k} <= 1 is False, so we need to recurse.`,
          `Shake doll ${k}. It rattles, so there is another doll inside.`);
        t.toy.dolls[d].open = true;
        t.snap('rec', `To work out ${k} * factorial(${k - 1}), Python first calls factorial(${k - 1}). This frame pauses on this line until that call returns.`,
          `Twist doll ${k} open. It waits, top off, while we deal with the doll inside.`);
        const sub = go(k - 1, d + 1);
        t.toy.active = d;
        t.toy.dolls[d].got = sub;
        fr.locals.result = V(k * sub);
        t.snap('rec', `factorial(${k - 1}) returned ${sub}. The paused frame picks up where it left off: result = ${k} * ${sub} = ${k * sub}.`,
          `Doll ${k - 1} goes back inside with its note "${sub}". Doll ${k} works out ${k} × ${sub} = ${k * sub}.`);
        t.toy.dolls[d].open = false;
        t.toy.dolls[d].result = k * sub;
        t.snap('ret', `return ${k * sub}. This frame pops, and the value goes back to whoever called factorial(${k}).`,
          `Doll ${k} closes up and passes out the note "${k * sub}".`, { ret: { v: k * sub, frame: fr.id } });
        t.ret(); t.toy.dolls.pop();
        return k * sub;
      };
      const res = go(n, 0);
      t.toy.final = { n, res };
      t.toy.active = null;
      t.out.push(String(res));
      t.snap('call', `factorial(${n}) returned ${res}, and print writes it to the output. Only the module frame is left on the stack.`,
        `All the dolls are nested back together. The note on the outside says ${res}.`, { done: true });
      return t.steps;
    },
  };

  /* ---------------- CLOSURES · backpack ---------------- */
  const closures = {
    id: 'closures',
    title: 'Closures',
    toyName: 'Backpack memory',
    stageTitle: 'The backpack that remembers',
    bigIdea: 'A closure is an inner function that keeps the variables it needs from the function that made it. Python stores them in cells, which work like a backpack (increment.__closure__). The backpack stays with the function after its maker has finished running.',
    params: [
      { key: 'start', label: 'start', type: 'range', min: 0, max: 20, value: 10 },
      { key: 'a', label: 'first step', type: 'range', min: 1, max: 9, value: 1 },
      { key: 'b', label: 'second step', type: 'range', min: 1, max: 9, value: 5 },
    ],
    code: (p) => [
      ['d1', 'def make_counter(start):'],
      ['cnt', '    count = start'],
      ['d2', '    def increment(step):'],
      ['nl', '        nonlocal count'],
      ['add', '        count += step'],
      ['r2', '        return count'],
      ['r1', '    return increment'],
      ['', ''],
      ['mk', `tally = make_counter(${p.start})`],
      ['c1', `print(tally(${p.a}))`],
      ['c2', `print(tally(${p.b}))`],
    ],
    gen(p) {
      const start = +p.start, steps = [+p.a, +p.b];
      const t = new Tracer();
      t.toy = { house: null, kid: false, bound: false, using: false, packOpen: false, log: [], bubble: null };
      const mk = t.fn('make_counter', ['start']);
      t.G.make_counter = R(mk);
      t.snap('d1', 'def creates the make_counter function object. Nothing inside it runs yet.',
        'A backpack workshop opens its doors. No backpacks have been packed yet.');
      t.snap('mk', `Python reaches tally = make_counter(${start}). The right-hand side runs first, so make_counter is called.`,
        'We knock on the workshop door.');
      const fr = t.call('make_counter', mk, { start: V(start) });
      t.toy.house = 'active';
      const c = t.cell(V(start));
      fr.locals.count = C(c);
      t.snap('cnt', `count = ${start}. The inner function uses count, so Python stores it in a cell. A cell is a small box that can outlive this frame.`,
        `Inside the workshop, a tag reading "count: ${start}" gets written.`);
      const inc = t.fn('increment', ['step'], { count: C(c) });
      fr.locals.increment = R(inc);
      t.toy.kid = true;
      t.snap('d2', 'def increment runs. Python builds a new function object and attaches the count cell to it as increment.__closure__.',
        'A little helper is built, and the count tag goes into its backpack.');
      t.snap('r1', 'return increment hands the function object, backpack and all, back to the caller.',
        'The helper walks out of the workshop wearing the backpack.', { ret: { ref: inc, frame: fr.id } });
      t.ret();
      t.G.tally = R(inc);
      t.toy.house = 'gone';
      t.toy.bound = true;
      t.snap('mk', "make_counter's frame has been popped and its local variables are gone. The count cell survives because increment still refers to it. The global name tally now points to increment.",
        'The workshop shuts for good, but the helper (now called tally) still has the count tag in its backpack.');
      steps.forEach((s, i) => {
        const tag = i === 0 ? 'c1' : 'c2';
        t.toy.bubble = null;
        t.snap(tag, `Calling tally(${s}). tally is the increment function, so Python pushes a fresh increment frame.`,
          `We ask the helper to add ${s}.`);
        const f2 = t.call('increment', inc, { step: V(s) });
        t.toy.using = true;
        t.snap('nl', 'nonlocal count tells Python that count is not a new local variable. It is the cell from the enclosing scope, the one in the backpack.',
          'The helper reaches into its backpack instead of starting from a blank tag.');
        const before = t.cells[c].v;
        t.cells[c] = V(before + s);
        t.toy.packOpen = true;
        t.snap('add', `count += ${s}. The cell changes from ${before} to ${before + s}. This change stays for every later call.`,
          `The helper crosses out ${before} on the tag and writes ${before + s}.`);
        t.toy.bubble = before + s;
        t.snap('r2', `return count gives back ${before + s}, and the increment frame pops. The cell stays where it is.`,
          `The helper says "${before + s}!" and zips the backpack shut.`, { ret: { v: before + s, frame: f2.id } });
        t.ret();
        t.toy.using = false; t.toy.packOpen = false;
        t.out.push(String(before + s));
        t.toy.log.push(`tally(${s}) → ${before + s}`);
        t.snap(tag, `print writes ${before + s}. ${i === 0 ? 'Watch what happens on the next call. count starts from ' + (before + s) + ', not ' + start + '.' : 'Two calls in, and count kept its value between them. That is what a closure does.'}`,
          i === 0 ? 'The backpack still holds the new number, ready for next time.' : 'The helper remembered everything without any global variables.', { done: i === 1 });
      });
      return t.steps;
    },
  };

  /* ---------------- CURRYING · toy kits ---------------- */
  const KINDS = ['train', 'duck', 'robot', 'bear'];
  const COLORS = ['red', 'blue', 'yellow', 'green', 'purple'];
  const SIZES = ['big', 'tiny', 'giant', 'mini'];
  const currying = {
    id: 'currying',
    title: 'Currying',
    toyName: 'Toy assembly kits',
    stageTitle: 'One part at a time: toy kits',
    bigIdea: 'Currying splits a function with many arguments into a chain of one-argument functions. Each call fills in one part and returns a new, more complete kit, and the parts filled so far ride along in its closure. Partly built kits can be saved and reused.',
    params: [
      { key: 'kind', label: 'kind', type: 'select', options: KINDS, value: 'train' },
      { key: 'color', label: 'color', type: 'select', options: COLORS, value: 'red' },
      { key: 'size', label: 'size', type: 'select', options: SIZES, value: 'big' },
    ],
    size2: (p) => (p.size === 'tiny' ? 'giant' : 'tiny'),
    code(p) {
      return [
        ['d1', 'def make_toy(kind):'],
        ['d2', '    def paint(color):'],
        ['d3', '        def size_up(size):'],
        ['r3', '            return f"{size} {color} {kind}"'],
        ['r2', '        return size_up'],
        ['r1', '    return paint'],
        ['', ''],
        ['a1', `maker = make_toy("${p.kind}")`],
        ['a2', `painted = maker("${p.color}")`],
        ['a3', `print(painted("${p.size}"))`],
        ['a4', `print(painted("${this.size2(p)}"))`],
      ];
    },
    gen(p) {
      const { kind, color, size } = p;
      const size2 = this.size2(p);
      const t = new Tracer();
      t.toy = { kits: [], built: [], active: null, building: null };
      const mt = t.fn('make_toy', ['kind']);
      t.G.make_toy = R(mt);
      t.toy.kits.push({ fid: mt, label: 'make_toy', filled: {} });
      t.snap('d1', 'def creates make_toy. It looks like it takes one argument, but it returns another function instead of a finished toy.',
        'An empty kit box arrives with three slots: kind, color and size.');

      t.snap('a1', `Calling make_toy("${kind}").`, `We drop "${kind}" into the first slot.`);
      t.toy.active = mt;
      const f1 = t.call('make_toy', mt, {});
      const ck = t.cell(V(kind));
      f1.locals.kind = C(ck);
      const pf = t.fn('paint', ['color'], { kind: C(ck) });
      f1.locals.paint = R(pf);
      t.toy.kits.push({ fid: pf, label: 'paint', filled: { kind } });
      t.snap('d2', `Inside make_toy, def paint builds a new function whose closure keeps kind = "${kind}".`,
        `A new kit appears with the "${kind}" part already clicked in.`);
      t.snap('r1', 'return paint. The half-filled kit goes back to the caller, and the frame pops.',
        'The kit with one slot filled is handed back.', { ret: { ref: pf, frame: f1.id } });
      t.ret(); t.G.maker = R(pf); t.toy.active = null;
      t.snap('a1', `maker now points to paint, which remembers kind = "${kind}".`,
        'We label this one-slot kit "maker" and keep it on the shelf.');

      t.snap('a2', `Calling maker("${color}"), which runs paint.`, `We drop "${color}" into the second slot.`);
      t.toy.active = pf;
      const f2 = t.call('paint', pf, {});
      const cc = t.cell(V(color));
      f2.locals.color = C(cc);
      const sf = t.fn('size_up', ['size'], { color: C(cc), kind: C(ck) });
      f2.locals.size_up = R(sf);
      t.toy.kits.push({ fid: sf, label: 'size_up', filled: { kind, color } });
      t.snap('d3', `def size_up builds a third function. Its closure holds color = "${color}" and also kind, which it picks up from paint's closure.`,
        `An even fuller kit appears: ${kind} + ${color}. Only the size is missing.`);
      t.snap('r2', 'return size_up. The frame pops, and the closure cells go along with the returned function.',
        'The two-slot kit is handed back.', { ret: { ref: sf, frame: f2.id } });
      t.ret(); t.G.painted = R(sf); t.toy.active = null;
      t.snap('a2', 'painted now points to size_up. This is a partly applied function that is still waiting for one more argument.',
        `We put the ${color} ${kind} kit on the shelf as "painted".`);

      [[size, 'a3'], [size2, 'a4']].forEach(([sz, tag], i) => {
        t.snap(tag, `Calling painted("${sz}"), which is the last argument.`, `We drop "${sz}" into the last slot.`);
        t.toy.active = sf; t.toy.building = sz;
        const f3 = t.call('size_up', sf, { size: V(sz) });
        const s = `${sz} ${color} ${kind}`;
        t.snap('r3', `Every argument is known now: size is a local, and color and kind come from the closure cells. The f-string builds "${s}".`,
          'All three slots are full, so the toy snaps together.', { ret: { v: `'${s}'`, frame: f3.id } });
        t.ret();
        t.toy.built.push({ kind, color, size: sz });
        t.toy.active = null; t.toy.building = null;
        t.out.push(s);
        t.snap(tag, i === 0
          ? `print writes "${s}". painted is still on the shelf, so we can use it again.`
          : `print writes "${s}". The same partly applied function made a second toy without asking for kind or color again.`,
          i === 0 ? 'One toy built, and the kit is still there to use again.' : 'Two toys came from one saved kit. That reuse is the point of currying.', { done: i === 1 });
      });
      return t.steps;
    },
  };

  /* ---------------- DECORATORS · gift wrapping ---------------- */
  const decorators = {
    id: 'decorators',
    title: 'Decorators',
    toyName: 'Gift wrapping',
    stageTitle: 'Wrapping the gift',
    bigIdea: 'A decorator takes a function and returns a new function (the wrapper) that runs extra code around the original. @ribbon on top of @box is shorthand for greet = ribbon(box(greet)). Each wrapper keeps the function it wraps in its backpack as func. Calling greet means unwrapping each layer from the outside in.',
    params: [
      { key: 'name', label: 'name', type: 'text', value: 'Ada' },
      { key: 'ribbon', label: '@ribbon', type: 'check', value: true },
      { key: 'box', label: '@box', type: 'check', value: true },
    ],
    defs: {
      box: { msg: 'open the box', l: '[', r: ']' },
      ribbon: { msg: 'untie the ribbon', l: '~', r: '~' },
    },
    layers(p) { // outer → inner
      return ['ribbon', 'box'].filter((k) => p[k]);
    },
    code(p) {
      const L = this.layers(p);
      const lines = [];
      ['box', 'ribbon'].filter((k) => p[k]).forEach((k) => {
        const d = this.defs[k];
        lines.push([`${k}_d`, `def ${k}(func):`]);
        lines.push([`${k}_w`, `    def ${k}_wrapper(name):`]);
        lines.push([`${k}_p`, `        print("${d.msg}")`]);
        lines.push([`${k}_r`, `        return "${d.l}" + func(name) + "${d.r}"`]);
        lines.push([`${k}_rr`, `    return ${k}_wrapper`]);
        lines.push(['', '']);
      });
      L.forEach((k) => lines.push([`at_${k}`, `@${k}`]));
      lines.push(['g_d', 'def greet(name):']);
      lines.push(['g_r', '    return "hi " + name']);
      lines.push(['', '']);
      lines.push(['call', `print(greet("${clean(p.name, 'Ada')}"))`]);
      return lines;
    },
    gen(p) {
      const name = clean(p.name, 'Ada');
      const L = this.layers(p);
      const t = new Tracer();
      t.toy = { core: 'idle', layers: [], coreResult: null, phase: 'define' }; // layers inner → outer
      const decoFn = {};
      ['box', 'ribbon'].filter((k) => p[k]).forEach((k) => {
        decoFn[k] = t.fn(k, ['func'], {}, { kind: 'decorator' });
        t.G[k] = R(decoFn[k]);
        t.snap(`${k}_d`, `def ${k} creates a decorator, which is a function that takes a function and returns a new one.`,
          `A roll of ${k === 'box' ? 'box-and-paper' : 'ribbon'} goes on the wrapping table.`);
      });
      const g = t.fn('greet', ['name'], {}, { kind: 'original' });
      t.toy.core = 'made';
      if (L.length) {
        t.snap('g_d', `Python builds the plain greet function object first. ${L.length > 1 ? 'Decorators are applied from the bottom up, closest to def first.' : 'Next, the decorator gets applied to it.'} The name greet is not bound yet.`,
          'The present itself is ready: a small gift that says "hi". It is not wrapped yet.');
      } else {
        t.G.greet = R(g);
        t.snap('g_d', 'There are no decorators, so def simply binds greet to the plain function.',
          'The present sits on the table unwrapped. Tick a decorator above to wrap it.');
      }
      let current = g;
      [...L].reverse().forEach((k) => {
        const fr = t.call(k, decoFn[k], {});
        const cell = t.cell(R(current));
        fr.locals.func = C(cell);
        t.toy.wrapping = k;
        t.snap(`${k}_d`, `@${k} calls ${k}(func), passing in the function that is wrapped so far.`,
          `We bring the gift over to the ${k} station.`);
        const w = t.fn(`${k}_wrapper`, ['name'], { func: C(cell) }, { kind: 'wrapper', wraps: current });
        fr.locals[`${k}_wrapper`] = R(w);
        t.toy.layers.push({ k, state: 'closed', result: null });
        t.snap(`${k}_w`, `def ${k}_wrapper builds a new function. Its closure holds func, the function it wraps, which works like a backpack.`,
          `A ${k === 'box' ? 'patterned box' : 'ribbon'} goes around the gift, and the old gift is safe inside.`);
        t.snap(`${k}_rr`, `return ${k}_wrapper. The decorator gives back the wrapper instead of the original.`,
          'The wrapped package comes off the table.', { ret: { ref: w, frame: fr.id } });
        t.ret();
        t.toy.wrapping = null;
        current = w;
        if (k === L[0]) t.G.greet = R(w);
        t.snap(`at_${k}`, k === L[0]
          ? `All decorators are applied. greet now points to ${k}_wrapper, and the original greet is only reachable through the chain of func cells.`
          : `This intermediate wrapper is not named yet, because the next decorator up wraps it again.`,
          k === L[0] ? `The finished present carries the label "greet". ${L.length > 1 ? 'There are layers inside layers.' : ''}` : 'There is one more layer to add.');
      });
      t.toy.phase = 'call';
      t.snap('call', `Calling greet("${name}"). ${L.length ? `This actually calls ${L[0]}_wrapper.` : 'This calls the plain function.'}`,
        'Time to open the present.');

      const call = (i) => { // i indexes L (outer → inner); i === L.length → original
        if (i === L.length) {
          const fr = t.call('greet', g, { name: V(name) });
          t.toy.core = 'open';
          const r = 'hi ' + name;
          t.toy.coreResult = r;
          t.snap('g_r', `This is the original greet. It returns "${r}" and knows nothing about the wrapping.`,
            `The gift in the middle! Its card says "${r}".`, { ret: { v: `'${r}'`, frame: fr.id } });
          t.ret();
          return r;
        }
        const k = L[i], d = this.defs[k];
        const li = L.length - 1 - i;
        const fr = t.call(`${k}_wrapper`, null, { name: V(name) });
        const wid = t.heap.find((h) => h.name === `${k}_wrapper`).id;
        fr.fn = wid;
        t.toy.layers[li].state = 'open';
        t.snap(`${k}_w`, `A ${k}_wrapper frame is pushed. It gets name = "${name}".`, `We start working on the ${k} layer.`);
        t.out.push(d.msg);
        t.snap(`${k}_p`, `The wrapper runs its own extra code first and prints "${d.msg}". This is the "before" part of a decorator.`,
          k === 'box' ? 'Lift the lid of the box.' : 'Untie the ribbon.');
        t.snap(`${k}_r`, `It calls func(name). func comes from the closure: ${i + 1 < L.length ? L[i + 1] + '_wrapper' : 'the original greet'}. This frame pauses.`,
          'Reach inside for the next layer.');
        const inner = call(i + 1);
        const r = d.l + inner + d.r;
        t.toy.layers[li].result = r;
        t.snap(`${k}_r`, `func returned "${inner}". The wrapper adds to it on the way out and returns "${r}". This is the "after" part.`,
          `The ${k} layer adds its trim to the card: "${r}".`, { ret: { v: `'${r}'`, frame: fr.id } });
        t.toy.layers[li].state = 'done';
        t.ret();
        return r;
      };
      const res = call(0);
      t.out.push(res);
      t.toy.phase = 'done';
      t.snap('call', `print writes "${res}". Every wrapper ran its code before and after the original, and greet itself did not change.`,
        'The present has been opened, and each layer added its own flourish to the message.', { done: true });
      return t.steps;
    },
  };


  /* ---------------- LAMBDAS · pocket gadgets ---------------- */
  const LAMBDA_TOYS = [['train', 4, 'red'], ['duck', 2, 'yellow'], ['robot', 7, 'blue'], ['bear', 3, 'purple']];
  const SORTS = {
    'price, low to high': { expr: 't[1]', key: (t) => t[1], show: (t) => String(t[1]) },
    'price, high to low': { expr: '-t[1]', key: (t) => -t[1], show: (t) => String(-t[1]) },
    'name, A to Z': { expr: 't[0]', key: (t) => t[0], show: (t) => `'${t[0]}'` },
  };
  const lambdas = {
    id: 'lambdas',
    title: 'Lambdas',
    toyName: 'Pocket gadgets',
    stageTitle: 'Pocket gadgets with no name',
    bigIdea: 'A lambda is a small function written as one expression: lambda inputs: result. It builds the same kind of function object as def, but it has no name of its own (Python calls it <lambda>) and it returns its expression automatically. Lambdas are handy for quick, throwaway jobs, like telling sorted() what to sort by.',
    params: [
      { key: 'n', label: 'n (number to square)', type: 'range', min: 1, max: 9, value: 6 },
      { key: 'sort', label: 'sort toys by', type: 'select', options: Object.keys(SORTS), value: 'price, low to high' },
    ],
    code: (p) => [
      ['sq', 'square = lambda x: x * x'],
      ['', '# same as: def square(x): return x * x'],
      ['c1', `print(square(${p.n}))`],
      ['', ''],
      ['toys', 'toys = [("train", 4), ("duck", 2),'],
      ['toys2', '        ("robot", 7), ("bear", 3)]'],
      ['srt', `ranked = sorted(toys, key=lambda t: ${SORTS[p.sort].expr})`],
      ['c2', 'print([name for name, price in ranked])'],
    ],
    gen(p) {
      const n = +p.n, S = SORTS[p.sort] || SORTS['price, low to high'];
      const t = new Tracer();
      t.toy = { gadgets: [], active: null, sq: null, belt: [], activeToy: null, sorted: false };
      const sq = t.fn('<lambda>', ['x'], {}, { kind: 'lambda', src: 'lambda x: x * x' });
      t.G.square = R(sq);
      t.toy.gadgets.push({ fid: sq, src: 'lambda x: x * x', job: 'squares a number' });
      t.snap('sq', 'The lambda expression builds a function object on the spot. Its built-in name is <lambda>, because lambdas have no name of their own. The assignment then binds the global name square to it.',
        'We snap together a tiny pocket gadget. Nothing is engraved on it, so we stick a note that says "square" on the side.');
      t.snap('c1', `Python reaches print(square(${n})). square is just a name pointing at the lambda, so calling it works exactly like calling a def function.`,
        `We drop the number ${n} into the square gadget.`);
      t.toy.active = sq; t.toy.sq = { x: n, out: null };
      const f1 = t.call('<lambda>', sq, { x: V(n) });
      t.snap('sq', `A <lambda> frame is pushed with x = ${n}. The body is the single expression x * x. There is no return keyword: a lambda always returns the value of its expression.`,
        `The gadget whirs: ${n} × ${n}.`);
      t.toy.sq.out = n * n;
      t.snap('sq', `x * x evaluates to ${n * n}, and the lambda returns it automatically. The frame pops.`,
        `Out pops a token that says ${n * n}.`, { ret: { v: n * n, frame: f1.id } });
      t.ret(); t.toy.active = null;
      t.out.push(String(n * n));
      t.snap('c1', `print writes ${n * n}. So far a lambda looks just like a short def. Next comes the job lambdas are really good at.`,
        'The square gadget goes back in our pocket, ready for another number.');

      t.G.toys = { raw: '[4 toys]' };
      t.toy.belt = LAMBDA_TOYS.map(([name, price, color], i) => ({ i, name, price, color, key: null }));
      t.snap('toys', 'toys is a list of tuples. Each tuple holds a name and a price, so t[0] is the name and t[1] is the price.',
        'Four toys roll onto the conveyor belt, each with a price tag.');
      const inl = t.fn('<lambda>', ['t'], {}, { kind: 'lambda', src: `lambda t: ${S.expr}` });
      t.toy.gadgets.push({ fid: inl, src: `lambda t: ${S.expr}`, job: 'reads the sort key' });
      t.snap('srt', `Before sorted runs, Python evaluates its arguments. lambda t: ${S.expr} builds a second function object right inside the call. No name is ever bound to it; it is passed straight in as key.`,
        'We build a second gadget, a tag reader, and hand it straight to the sorting machine. This one never gets a sticky note.');
      t.toy.active = inl;
      LAMBDA_TOYS.forEach((toy, i) => {
        const shown = `("${toy[0]}", ${toy[1]})`;
        t.toy.activeToy = i;
        const fr = t.call('<lambda>', inl, { t: { raw: shown } });
        const k = S.show(toy);
        t.toy.belt[i].key = k;
        t.snap('srt', `sorted (a built-in written in C) calls the key function once per item. Here t = ${shown}, and ${S.expr} gives ${k}.`,
          `The ${toy[0]} slides under the tag reader and gets stamped "${k}".`, { ret: { v: k, frame: fr.id } });
        t.ret();
      });
      t.toy.activeToy = null; t.toy.active = null;
      const ranked = LAMBDA_TOYS.slice().sort((a, b) => { const x = S.key(a), y = S.key(b); return x < y ? -1 : x > y ? 1 : 0; });
      t.toy.sorted = true;
      t.toy.belt.forEach((b) => { b.rank = ranked.findIndex((r) => r[0] === b.name); });
      t.heap = t.heap.filter((h) => h.id !== inl);
      t.toy.gadgets = t.toy.gadgets.filter((g) => g.fid !== inl);
      t.G.ranked = { raw: '[' + ranked.map((r) => `("${r[0]}", ${r[1]})`).join(', ') + ']' };
      t.snap('srt', `sorted orders the items by the keys it collected and returns a new list, which is bound to ranked. Nothing refers to the inline lambda any more, so Python frees it.`,
        'The toys line up in order of their stamps. The tag reader did its job and gets tossed, which is fine because we never needed it again.');
      const names = ranked.map((r) => `'${r[0]}'`);
      t.out.push('[' + names.join(', ') + ']');
      t.snap('c2', `print writes the names in their new order: [${names.join(', ')}]. The original toys list is unchanged; sorted always builds a new list.`,
        'The belt shows the sorted toys. One named gadget is still in our pocket, and the throwaway one is gone.', { done: true });
      return t.steps;
    },
  };

  window.TOYBOX = { lessons: [lambdas, recursion, closures, currying, decorators], esc, KINDS, COLORS };
})();
