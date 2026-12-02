# The fun() Factory

**Watch Python functions run, one step at a time.**

The fun() Factory is an interactive playground for learning five tricky Python function ideas. Each lesson steps through real Python code line by line. It pairs every step with a toy picture of the idea and shows a live view of the call stack, the function objects in memory, and the printed output.

Live site: [thefunfactory.atlantadaniel.com](https://thefunfactory.atlantadaniel.com)

## Lessons

| Lesson | Toy picture | What you'll see |
| --- | --- | --- |
| Lambdas | Pocket gadgets | A named lambda (`square`) and a throwaway lambda passed to `sorted(key=...)`, stamping toys on a conveyor belt |
| Recursion | Nesting dolls | `factorial(n)` opening dolls down to the base case, then passing answers back out |
| Closures | Backpack memory | A counter that keeps `count` in its `__closure__` "backpack" after its maker has finished running |
| Currying | Toy assembly kits | A chain of one-argument functions that fill in kind, color and size one slot at a time |
| Decorators | Gift wrapping | `@ribbon` and `@box` wrapping `greet`, then unwrapping layer by layer when it's called |

## Features

- **Step-by-step playback:** play, pause, step forward or back, scrub the timeline, and change the speed.
- **Two kinds of narration:** each step explains what Python is doing and what is happening with the toys.
- **Inspector panels:** the call stack (with paused frames), function objects with their closure cells, and program output.
- **Your own inputs:** change values such as `n`, the sort key, toy parts, or which decorators to apply, and the trace rebuilds right away.
- **Keyboard shortcuts:** `←` / `→` to step, `Space` to play, and `Home` / `End` to jump.
- Responsive layout for desktop and mobile, with support for reduced-motion settings.

## Run it locally

There is no build step and there are no dependencies: it's plain HTML, CSS and JavaScript.

```bash
git clone https://github.com/isobel78/The-Fun-Factory.git
cd The-Fun-Factory
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). You can also open `index.html` directly in a browser.

## Project structure

```
index.html   Page layout: code panel, controls, toy stage, inspector
style.css    Visual design, toy scenes and responsive rules
lessons.js   Lesson definitions and trace generators that replay Python's behavior as snapshots
app.js       Rendering, toy-stage animations, playback controls and keyboard shortcuts
```

### Adding a lesson

Each lesson in `lessons.js` is an object with `id`, `title`, `toyName`, `params`, `code(params)` and `gen(params)`. `gen` uses the `Tracer` helper to push frames, create function objects and cells, and record snapshots with `snap(lineTag, pythonText, toyText)`. Add the lesson to the `lessons` array, then add a matching scene with `mount` and `update` methods to `scenes` in `app.js`.

## Deployment

The site is static and deployed on [Vercel](https://vercel.com). From the project folder:

```bash
vercel deploy --prod
```
