// For frameworks that take components (Astro): each machine with a view is
// also exported under its own name, Greeter for createGreeter, typed so
// that its props are the machine's context. The compiler knows nothing of
// this; it is read from the module's declarations and appended.

// The machines with a view, by name: those whose machine type has the
// view's nodes. Since liblucy 0.17 the declarations are the same for every
// target, with XMachine (nodes) and XServerMachine (render()); render() in
// XMachine is what older ssr declarations had.
function machinesWithViews(dts) {
  const names = [];
  for(const match of dts.matchAll(/^export function create([A-Z][\w$]*)\b/gm)) {
    const name = match[1];
    const start = dts.indexOf(`export interface ${name}Machine`);
    const end = dts.indexOf('\n}', start);
    const body = start < 0 ? '' : dts.slice(start, end);
    if(/^\s+(nodes: ChildNode\[\];|render\(\): string;)$/m.test(body)) {
      names.push(name);
    }
  }
  return names;
}

// export { createGreeter as Greeter };
export function componentExports(js, dts) {
  const names = machinesWithViews(dts);
  if(names.length === 0) {
    return js;
  }
  return js + `\nexport { ${names.map(name => `create${name} as ${name}`).join(', ')} };\n`;
}

// The props are the context: any of its keys, and the inputs, which are
// required as they are for the factory.
export function componentDeclarations(dts) {
  const names = machinesWithViews(dts);
  if(names.length === 0) {
    return dts;
  }
  let out = dts + '\n// Each machine with a view as a component: its props are its context.\n';
  for(const name of names) {
    const keys = new RegExp(`^export type ${name}ContextKey = `, 'm').test(dts)
      ? `Partial<Record<${name}ContextKey, unknown>>`
      : 'Record<string, unknown>';
    const inputs = new RegExp(`^export interface ${name}Input \\{`, 'm').test(dts) ? ` & ${name}Input` : '';
    out += `export type ${name}Props = ${keys}${inputs};\n`;
    out += `export declare const ${name}: (props: ${name}Props) => unknown;\n`;
  }
  return out;
}
