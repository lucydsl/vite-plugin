import { readFile, writeFile } from 'node:fs/promises';
import { ready, compile } from '@lucy/liblucy';
import { componentDeclarations, componentExports } from './components.js';

// Ids that end in .lucy. An id with a query (?raw, ?url) is some other
// plugin's to handle, so it doesn't match.
const lucyId = /\.lucy$/;

/**
 * A Vite plugin that compiles .lucy files to JavaScript modules.
 * @param options {{ dts?: boolean, hydrate?: boolean, components?: boolean }}
 * @returns {import('vite').Plugin}
 */
export default function lucy(options = {}) {
  const dts = options.dts ?? true;
  // Both sides are compiled for hydration, so that they agree: the
  // server's HTML marks what changes, and the browser's machines take it
  // over.
  const hydrate = options.hydrate ?? false;
  // Each machine with a view also exported as a component, for frameworks
  // that render components (@lucy/astro turns this on).
  const components = options.components ?? false;
  // The source each module's warnings were last reported for. A module
  // compiled for the browser and the server warns once, and again only
  // when it changes.
  const warned = new Map();

  return {
    name: 'lucy',

    transform: {
      // Vite and Rolldown check the filter before calling the handler, so
      // other modules never reach the plugin's JavaScript.
      filter: { id: lucyId },
      async handler(source, id, transformOptions) {
        // Hosts older than hook filters (Vite before 6.3) call the handler
        // for every module.
        if(!lucyId.test(id)) {
          return null;
        }

        await ready;

        // A module for the server gets the ssr target, where a machine's
        // view is the HTML its render() returns; one for the browser gets
        // the DOM. Vite says which in the hook's options, and also, from 6
        // on, in the environment the module is for.
        const ssr = transformOptions?.ssr ?? this.environment?.config.consumer === 'server';
        const target = ssr ? 'ssr' : 'dom';

        let out;
        try {
          // The plugin reports the errors and warnings itself, at their
          // file and line, rather than the compiler printing them.
          out = compile(source, id, { target, hydrate, print: false });
        } catch(err) {
          const errors = err.diagnostics?.filter(d => d.severity === 'error') ?? [];
          if(errors.length === 0) {
            throw err;
          }
          // Every error, at the first's place; each with its own line when
          // there's more than one.
          const [first] = errors;
          this.error({
            message: errors.length === 1 ? first.message :
              errors.map(error => `${error.message} (${error.line}:${error.column})`).join('\n'),
            id,
            loc: { file: id, line: first.line, column: first.column }
          });
        }

        // liblucy before 0.11 printed its warnings and didn't return them.
        if(warned.get(id) !== source) {
          warned.set(id, source);
          for(const warning of out.warnings ?? []) {
            this.warn(warning.line > 0 ?
              { message: warning.message, id, loc: { file: id, line: warning.line, column: warning.column } } :
              { message: warning.message, id });
          }
        }

        // The declarations are those of the browser's module. The server's
        // differ only in its view (render() in place of dom and nodes), and
        // writing both would flip the file between them.
        if(dts && !ssr) {
          await writeDeclarations(id, components ? componentDeclarations(out.dts) : out.dts);
        }

        return {
          code: components ? componentExports(out.js, out.dts) : out.js,
          map: { mappings: '' },
          // Rolldown picks a module's type from its extension, and has
          // none for .lucy.
          moduleType: 'js'
        };
      }
    }
  };
}

// TypeScript reads the types of toggle.lucy from toggle.lucy.d.ts, with
// its allowArbitraryExtensions option. The file is left alone when it's
// already right, so that nothing watching it sees a change.
async function writeDeclarations(id, text) {
  const file = id.replace(lucyId, '.lucy.d.ts');
  const current = await readFile(file, 'utf8').catch(() => null);
  if(current !== text) {
    await writeFile(file, text);
  }
}
