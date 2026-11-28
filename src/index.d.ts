import type { Plugin } from 'vite';

export interface LucyOptions {
  /**
   * Write TypeScript declarations beside each .lucy file as it is
   * compiled: toggle.lucy gets toggle.lucy.d.ts, which types imports of
   * './toggle.lucy'. On by default; false turns it off.
   */
  dts?: boolean;
  /**
   * Compile for hydration. The server's render() marks where each key's
   * text, list and part is, and in the browser a machine with a view takes
   * over that HTML, given as its hydrate option, instead of making its
   * own. A machine the module spawns still makes its own. Off by default:
   * without it neither side has any code for hydration.
   */
  hydrate?: boolean;
  /**
   * Also export each machine with a view as a component, named after it:
   * Greeter for createGreeter, the same function, typed so that its props
   * are the machine's context (its inputs required). For frameworks that
   * render components; @lucy/astro turns it on. Off by default.
   */
  components?: boolean;
}

/** A Vite plugin that compiles .lucy files to JavaScript modules. */
export default function lucy(options?: LucyOptions): Plugin;
