import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, createServer } from 'vite';
import lucy from '@lucy/vite';

const root = fileURLToPath(new URL('./fixture/', import.meta.url));
const declarations = new URL('./fixture/toggle.lucy.d.ts', import.meta.url);

// Every compile of toggle.lucy writes its declarations.
after(() => rm(declarations, { force: true }));

function config(entry, options) {
  return {
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [lucy(options)],
    build: {
      write: false,
      lib: { entry, formats: ['es'] }
    }
  };
}

// The built bundle's code, as a module.
async function load(result) {
  const [{ output }] = [result].flat();
  const code = output[0].code;
  return import(`data:text/javascript,${encodeURIComponent(code)}`);
}

test('a build compiles .lucy imports', async () => {
  const { run } = await load(await build(config('main.js')));
  assert.deepEqual(run(), ['off', 'on']);
});

test('a .lucy file can be the entry', async () => {
  const { createToggle } = await load(await build(config('toggle.lucy')));
  assert.equal(createToggle().state, 'off');
});

test('the dev server serves .lucy files as JavaScript', async () => {
  const server = await createServer({
    ...config('main.js'),
    server: { middlewareMode: true, ws: false, watch: null }
  });
  try {
    const { code } = await server.environments.client.transformRequest('/toggle.lucy');
    assert.match(code, /export function createToggle\(/);
  } finally {
    await server.close();
  }
});

// The compiler prints the error itself as well, so it shows in the test
// output.
test('a compile error names the file and the line', async () => {
  await assert.rejects(build(config('broken.lucy')), err => {
    // Rolldown collects a build's errors; Rollup throws the first.
    const error = err.errors?.[0] ?? err;
    assert.equal(error.plugin, 'lucy');
    assert.match(err.message, /Unexpected identifier/);
    assert.match(error.id, /broken\.lucy$/);
    assert.equal(error.loc.line, 5);
    return true;
  });
});

test('the declarations are written beside the source', async () => {
  await rm(declarations, { force: true });
  await build(config('toggle.lucy'));
  assert.match(await readFile(declarations, 'utf8'), /export function createToggle</);
});

test('dts: false writes no declarations', async () => {
  await rm(declarations, { force: true });
  await build(config('toggle.lucy', { dts: false }));
  await assert.rejects(readFile(declarations), { code: 'ENOENT' });
});

// A view is DOM in the browser and HTML on a server, so each environment
// gets its own target.
test('the browser gets the dom target and the server the ssr target', async () => {
  const server = await createServer({
    ...config('main.js'),
    server: { middlewareMode: true, ws: false, watch: null }
  });
  try {
    const client = await server.environments.client.transformRequest('/greeter.lucy');
    assert.match(client.code, /cloneNode/);
    assert.doesNotMatch(client.code, /function render\(/);

    const ssr = await server.environments.ssr.transformRequest('/greeter.lucy');
    assert.match(ssr.code, /function render\(/);
    assert.doesNotMatch(ssr.code, /document|cloneNode/);

    const { createGreeter } = await server.ssrLoadModule('/greeter.lucy');
    const greeter = createGreeter({ context: { name: '<Ada>' } }).start();
    assert.equal(greeter.render(), '<p>Hello &#60;Ada&#62;</p>');
  } finally {
    await server.close();
    await rm(new URL('./fixture/greeter.lucy.d.ts', import.meta.url), { force: true });
  }
});

test('an ssr build gets the ssr target', async () => {
  const result = await build({ ...config('greeter.lucy'), build: { write: false, ssr: 'greeter.lucy' } });
  const { createGreeter } = await load(result);
  assert.equal(createGreeter({ context: { name: 'Bo' } }).start().render(), '<p>Hello Bo</p>');
});

test('hydrate: true compiles both sides for hydration', async () => {
  const server = await createServer({
    ...config('main.js', { hydrate: true }),
    server: { middlewareMode: true, ws: false, watch: null }
  });
  try {
    const client = await server.environments.client.transformRequest('/greeter.lucy');
    assert.match(client.code, /hydrate/);
    assert.doesNotMatch(client.code, /cloneNode/);
    const { createGreeter } = await server.ssrLoadModule('/greeter.lucy');
    assert.equal(createGreeter({ context: { name: 'Ada' } }).start().render(), '<p>Hello <!--[-->Ada<!--]--></p>');
  } finally {
    await server.close();
    await rm(new URL('./fixture/greeter.lucy.d.ts', import.meta.url), { force: true });
  }
});

test('components: true exports each machine with a view as a component', async () => {
  const declarations = new URL('./fixture/greeter.lucy.d.ts', import.meta.url);
  const server = await createServer({
    ...config('main.js', { components: true }),
    server: { middlewareMode: true, ws: false, watch: null }
  });
  try {
    const mod = await server.ssrLoadModule('/greeter.lucy');
    assert.equal(mod.Greeter, mod.createGreeter);
    assert.equal(mod.Greeter({ context: { name: 'Ada' } }).start().render(), '<p>Hello Ada</p>');
    const { code } = await server.environments.client.transformRequest('/greeter.lucy');
    assert.match(code, /export \{ createGreeter as Greeter \}/);
    const dts = await readFile(declarations, 'utf8');
    assert.match(dts, /export type GreeterProps = Partial<Record<GreeterContextKey, unknown>>;/);
    assert.match(dts, /export declare const Greeter: \(props: GreeterProps\) => unknown;/);
    // A machine without a view isn't a component.
    const toggle = await server.environments.client.transformRequest('/toggle.lucy');
    assert.doesNotMatch(toggle.code, /as Toggle/);
  } finally {
    await server.close();
    await rm(declarations, { force: true });
  }
});

// The compiler's warnings are reported by the plugin, each at its file and
// line, and not printed by the compiler.
test('warnings are reported at their file and line', async () => {
  const warnings = [];
  const printed = [];
  const log = console.log;
  console.log = (...args) => printed.push(args.join(' '));
  try {
    const base = config('warns.lucy', { dts: false });
    await build({
      ...base,
      build: { ...base.build, rollupOptions: { onwarn: warning => warnings.push(warning) } }
    });
  } finally {
    console.log = log;
  }
  const ours = warnings.filter(warning => warning.plugin === 'lucy');
  assert.deepEqual(ours.map(warning => [warning.message.replace(/^\[plugin lucy\] /, ''), warning.loc?.line, warning.loc?.column]), [
    ['State [on] is final, so its transitions are never taken.', 9, 14],
    ['Event [flicker] in state [off] is not declared by machine [light].', 4, 16]
  ]);
  assert.match(ours[0].id, /warns\.lucy$/);
  assert.deepEqual(printed.filter(line => line.includes('final')), [], 'the compiler printed nothing');
});

test('every error is in the build error', async () => {
  await assert.rejects(build(config('unknown.lucy', { dts: false })), err => {
    const error = err.errors?.[0] ?? err;
    assert.equal(error.plugin, 'lucy');
    assert.match(err.message, /Unknown state \[onn\].*\(3:14\)/);
    assert.match(err.message, /Unknown state \[offf\].*\(4:15\)/);
    assert.equal(error.loc.line, 3);
    return true;
  });
});
