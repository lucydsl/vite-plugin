# @lucy/vite

A [Vite](https://vite.dev/) plugin for [Lucy](https://lucy.spooky.click/). It compiles `.lucy` files to JavaScript modules, so you can import state machines straight from your source.

## Install

```shell
npm install @lucy/vite --save-dev
```

## Usage

Add the plugin to your Vite config:

__vite.config.js__

```js
import { defineConfig } from 'vite';
import lucy from '@lucy/vite';

export default defineConfig({
  plugins: [lucy()]
});
```

Then import a `.lucy` file. Each machine in it is exported as a function that creates the machine:

__toggle.lucy__

```lucy
machine toggle {
  initial state off {
    flip => on
  }

  state on {
    flip => off
  }
}
```

```js
import { createToggle } from './toggle.lucy';

const toggle = createToggle().start();
toggle.send('flip');
console.log(toggle.state); // 'on'
```

It works in the dev server and in builds. A file that doesn't compile fails the build, with every error and the first one's file and line. The compiler's warnings show in Vite's output as the plugin's, each at its file and line.

## Server rendering

A machine with a view compiles differently for the browser and for a server. In the browser its view is DOM, `machine.dom`, which it changes in place; on a server it's HTML, the string `machine.render()` returns. The plugin compiles each module for the environment Vite is building it for, so the same import works in both:

```js
// In server code, such as an SSR entry:
import { createGreeter } from './greeter.lucy';

const greeter = createGreeter({ context: { name: 'Ada' } }).start();
const html = greeter.render();
```

Machines without a view are the same on both sides.

### Hydration

By default the browser's machine makes its own view, and the page puts it in place of the server's HTML. With `hydrate: true`, both sides are compiled for hydration instead: the server's HTML marks where each key's text, list and part is, and the browser's machine takes over those nodes, keeping them, rather than making new ones:

```js
lucy({ hydrate: true })
```

```js
// In the browser, where host holds what greeter.render() returned:
const greeter = createGreeter({ context: { name: 'Ada' }, hydrate: host }).start();
```

The machine must start with the context the server rendered it with. Lists and parts are made again as the machine starts, in the places the server's were. A machine the module spawns, like an item of a list, still makes its own view, since it can be made after the page has loaded.

Each build has only the code for its own way: without `hydrate` there is none for hydration, and with it a machine that hydrates has no markup to parse.

### Components

With `components: true`, each machine with a view is also exported under its own name, as a component for frameworks that render them (`@lucy/astro` turns this on). `Greeter` is `createGreeter`, the same function, but its declaration types its props as the machine's context, with its inputs required:

```astro
---
import { Greeter } from './greeter.lucy';
---
<Greeter name="Ada" client:load />
```

The compiler doesn't know about this: the plugin adds the export and its declaration to what the compiler made, only when it's on.

## TypeScript

The plugin writes TypeScript declarations beside each `.lucy` file as it compiles it: `toggle.lucy` gets `toggle.lucy.d.ts`, which TypeScript reads for `import './toggle.lucy'` with no extra configuration. The states, the events `send` takes and the options the machine needs are all typed.

The declarations are the same for the browser's module and the server's, so code on either side checks against the one file. A factory's first type argument says which side the calling code is on: `'dom'`, the default, or `'ssr'`. On the server, say so, and the machine is typed with `render()` in place of `dom` and `nodes`, and with no `hydrate` option, without a cast:

```ts
// In server code:
const html = createGreeter<'ssr'>({ context: { name: 'Ada' } }).start().render();
```

The side is in the types only; nothing checks it's right. The context's type, when you give it, comes second: `createGreeter<'dom', GreeterContext>()`. (Up to `@lucy/vite` 0.4.5, with liblucy 0.16 and earlier, there was no side and it came first.) The server's types mention DOM types, so a TypeScript project that has only server code needs `"lib": ["dom"]` or `skipLibCheck`.

The declarations are written when Vite compiles the file, so a new machine has types once the dev server or a build has seen it. Whether to commit them is up to you: commit them and type checking works on a fresh clone; otherwise add `*.lucy.d.ts` to your `.gitignore` and build before you type check.

## Options

### dts

```js
lucy({ dts: false })
```

Stops the plugin writing the declarations. They are on by default.

## Requirements

Vite 6.3 or later. The plugin uses [hook filters](https://rolldown.rs/apis/plugin-api/hook-filters), so with Vite 8 (Rolldown) only `.lucy` files ever reach it.

## Releasing

Bump the version in `package.json`, then push a tag named `v<version>`. The Release workflow publishes to npm with trusted publishing.

## License

BSD-2-Clause
