// Lists, for every file under js/ and for sw.js, the names it uses that nothing in it declares
// (the equivalent of ESLint's no-undef, which this project does not install). In a project with
// no build step a name left behind by moving code between files is a ReferenceError that shows
// only when that line runs; this finds it without running anything.
// Needs Node's own copy of the acorn parser:  node --expose-internals tests/scopecheck.mjs
// Prints JSON: { "js/app.js": { "name": [line, ...] }, ... }
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const acorn = createRequire(import.meta.url)("internal/deps/acorn/acorn/dist/acorn");
const ROOT = fileURLToPath(new URL("../", import.meta.url));

class Scope {
  constructor(parent) { this.parent = parent; this.names = new Set(); }
  has(name) { for (let s = this; s; s = s.parent) if (s.names.has(name)) return true; return false; }
}

// Names a binding pattern declares: x, {a, b: c, ...d}, [e, , f = 1].
function patternNames(p, out = []) {
  if (!p) return out;
  switch (p.type) {
    case "Identifier": out.push(p.name); break;
    case "ObjectPattern": for (const x of p.properties) patternNames(x.type === "RestElement" ? x.argument : x.value, out); break;
    case "ArrayPattern": for (const x of p.elements) patternNames(x, out); break;
    case "RestElement": patternNames(p.argument, out); break;
    case "AssignmentPattern": patternNames(p.left, out); break;
  }
  return out;
}

export function freeNames(source) {
  const ast = acorn.parse(source, { ecmaVersion: "latest", sourceType: "module", locations: true, allowAwaitOutsideFunction: true });
  const free = {};
  const used = (name, node) => { (free[name] ||= []).push(node.loc.start.line); };
  const FUNCTION = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

  // var declarations anywhere inside a function (not inside a nested one) belong to the function.
  function hoistVars(node, scope) {
    if (!node || typeof node.type !== "string") return;
    if (FUNCTION.has(node.type)) return;
    if (node.type === "VariableDeclaration" && node.kind === "var") for (const d of node.declarations) patternNames(d.id).forEach((n) => scope.names.add(n));
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "type") continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((x) => hoistVars(x, scope));
      else if (v && typeof v.type === "string") hoistVars(v, scope);
    }
  }
  // let, const, class and function declarations directly in a list of statements.
  function declareBlock(statements, scope) {
    for (const s of statements) {
      const d = s.type === "ExportNamedDeclaration" || s.type === "ExportDefaultDeclaration" ? s.declaration : s;
      if (!d) continue;
      if (d.type === "VariableDeclaration" && d.kind !== "var") for (const x of d.declarations) patternNames(x.id).forEach((n) => scope.names.add(n));
      else if ((d.type === "FunctionDeclaration" || d.type === "ClassDeclaration") && d.id) scope.names.add(d.id.name);
      else if (d.type === "ImportDeclaration") for (const sp of d.specifiers) scope.names.add(sp.local.name);
    }
  }
  // Default values and computed keys inside a binding pattern are expressions.
  function bindingExpressions(p, scope) {
    if (!p) return;
    switch (p.type) {
      case "ObjectPattern": for (const x of p.properties) { if (x.type === "RestElement") bindingExpressions(x.argument, scope); else { if (x.computed) visit(x.key, scope); bindingExpressions(x.value, scope); } } break;
      case "ArrayPattern": p.elements.forEach((x) => bindingExpressions(x, scope)); break;
      case "RestElement": bindingExpressions(p.argument, scope); break;
      case "AssignmentPattern": bindingExpressions(p.left, scope); visit(p.right, scope); break;
    }
  }
  function fn(node, scope) {
    const inner = new Scope(scope);
    if (node.type === "FunctionExpression" && node.id) inner.names.add(node.id.name);
    inner.names.add("arguments");
    node.params.forEach((p) => patternNames(p).forEach((n) => inner.names.add(n)));
    hoistVars(node.body, inner);
    node.params.forEach((p) => bindingExpressions(p, inner));
    if (node.body.type === "BlockStatement") { declareBlock(node.body.body, inner); node.body.body.forEach((s) => visit(s, inner)); }
    else visit(node.body, inner);
  }
  function visit(node, scope) {
    if (!node) return;
    switch (node.type) {
      case "Identifier": if (!scope.has(node.name)) used(node.name, node); return;
      case "FunctionDeclaration": case "FunctionExpression": case "ArrowFunctionExpression": fn(node, scope); return;
      case "ClassDeclaration": case "ClassExpression": {
        const inner = new Scope(scope);
        if (node.id) inner.names.add(node.id.name);
        visit(node.superClass, inner);
        node.body.body.forEach((m) => visit(m, inner));
        return;
      }
      case "MethodDefinition": case "PropertyDefinition": if (node.computed) visit(node.key, scope); visit(node.value, scope); return;
      case "StaticBlock": { const inner = new Scope(scope); declareBlock(node.body, inner); node.body.forEach((s) => visit(s, inner)); return; }
      case "MemberExpression": visit(node.object, scope); if (node.computed) visit(node.property, scope); return;
      case "Property": if (node.computed) visit(node.key, scope); visit(node.value, scope); return;
      case "LabeledStatement": visit(node.body, scope); return;
      case "BreakStatement": case "ContinueStatement": case "MetaProperty": case "ImportDeclaration": case "ExportAllDeclaration": return;
      case "ExportNamedDeclaration": if (node.declaration) visit(node.declaration, scope); else if (!node.source) node.specifiers.forEach((s) => visit(s.local, scope)); return;
      case "ExportDefaultDeclaration": visit(node.declaration, scope); return;
      case "VariableDeclaration": for (const d of node.declarations) { bindingExpressions(d.id, scope); visit(d.init, scope); } return;
      case "BlockStatement": { const inner = new Scope(scope); declareBlock(node.body, inner); node.body.forEach((s) => visit(s, inner)); return; }
      case "CatchClause": {
        const inner = new Scope(scope);
        patternNames(node.param).forEach((n) => inner.names.add(n));
        bindingExpressions(node.param, inner);
        visit(node.body, inner);
        return;
      }
      case "ForStatement": case "ForInStatement": case "ForOfStatement": {
        const inner = new Scope(scope);
        const head = node.type === "ForStatement" ? node.init : node.left;
        if (head?.type === "VariableDeclaration") declareBlock([head], inner);
        if (node.type === "ForStatement") { visit(node.init, inner); visit(node.test, inner); visit(node.update, inner); }
        else { visit(node.left, inner); visit(node.right, inner); }
        visit(node.body, inner);
        return;
      }
      case "SwitchStatement": {
        visit(node.discriminant, scope);
        const inner = new Scope(scope);
        for (const c of node.cases) declareBlock(c.consequent, inner);
        for (const c of node.cases) { visit(c.test, inner); c.consequent.forEach((s) => visit(s, inner)); }
        return;
      }
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "type") continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === "string" && visit(x, scope));
      else if (v && typeof v.type === "string") visit(v, scope);
    }
  }
  const top = new Scope(null);
  hoistVars(ast, top);
  declareBlock(ast.body, top);
  ast.body.forEach((s) => visit(s, top));
  return free;
}

// The createSomething(ctx) pattern: a module's factory takes what it needs from the rest of the app
// in one object. A name the factory reads from ctx that the call does not pass is undefined at run
// time, in the one place the checks above cannot see. Returns a list of problems.
export function wiring(files) {
  const factories = new Map(); // name -> { file, needs: Set }
  const calls = [];            // { name, file, line, keys: Set, open: boolean }
  const walk = (node, fn) => {
    if (!node || typeof node.type !== "string") return;
    fn(node);
    for (const key of Object.keys(node)) {
      if (key === "loc") continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((x) => walk(x, fn));
      else if (v && typeof v.type === "string") walk(v, fn);
    }
  };
  for (const [file, source] of Object.entries(files)) {
    const ast = acorn.parse(source, { ecmaVersion: "latest", sourceType: "module", locations: true, allowAwaitOutsideFunction: true });
    walk(ast, (n) => {
      if (n.type === "FunctionDeclaration" && /^create[A-Z]/.test(n.id?.name || "") && n.params[0]?.type === "Identifier" && n.params[0].name === "ctx") {
        const needs = new Set();
        walk(n.body, (m) => {
          if (m.type === "VariableDeclarator" && m.init?.type === "Identifier" && m.init.name === "ctx" && m.id.type === "ObjectPattern") {
            for (const p of m.id.properties) if (p.type === "Property" && !p.computed) needs.add(p.key.name ?? p.key.value);
          }
          if (m.type === "MemberExpression" && m.object.type === "Identifier" && m.object.name === "ctx" && !m.computed) needs.add(m.property.name);
        });
        factories.set(n.id.name, { file, needs });
      }
      if (n.type === "CallExpression" && n.callee.type === "Identifier" && /^create[A-Z]/.test(n.callee.name) && n.arguments[0]?.type === "ObjectExpression") {
        const keys = new Set();
        let open = false;
        for (const p of n.arguments[0].properties) {
          if (p.type === "SpreadElement" || p.computed) open = true;
          else keys.add(p.key.name ?? p.key.value);
        }
        calls.push({ name: n.callee.name, file, line: n.loc.start.line, keys, open });
      }
    });
  }
  const problems = [];
  for (const [name, f] of factories) {
    const mine = calls.filter((c) => c.name === name);
    if (!mine.length) problems.push(`${f.file}: ${name} is never called`);
    for (const c of mine) {
      if (!c.open) for (const need of f.needs) if (!c.keys.has(need)) problems.push(`${c.file}:${c.line}: ${name} reads ctx.${need}, which this call does not pass`);
      for (const key of c.keys) if (!f.needs.has(key)) problems.push(`${c.file}:${c.line}: passes ${key} to ${name}, which never reads it`);
    }
  }
  return problems;
}

function jsFiles(dir) {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? jsFiles(join(dir, n)) : n.endsWith(".js") ? [join(dir, n)] : []));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === "--stdin") {
  // The source of one module on stdin, for the tests of this checker.
  console.log(JSON.stringify(freeNames(readFileSync(0, "utf8"))));
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === "--wiring-stdin") {
  console.log(JSON.stringify(wiring(JSON.parse(readFileSync(0, "utf8")))));
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === "--wiring") {
  const files = {};
  for (const path of jsFiles(join(ROOT, "js"))) files[path.slice(ROOT.length)] = readFileSync(path, "utf8");
  console.log(JSON.stringify(wiring(files)));
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = {};
  for (const path of [...jsFiles(join(ROOT, "js")), join(ROOT, "sw.js")]) out[path.slice(ROOT.length)] = freeNames(readFileSync(path, "utf8"));
  console.log(JSON.stringify(out));
}
