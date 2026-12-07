import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import type { Client } from "./client-form.tsx";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("./patient-tabs.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});
const exports: { PatientTabs?: ComponentType<Record<string, unknown>> } = {};
// Isolate unrelated forms/history and animation; render the actual header and MUI components.
runInNewContext(outputText, {
  exports,
  require: (id: string) => {
    if (id === "@/components/motion") return { Reveal: ({ children }: { children: ReactNode }) => children };
    if (id.startsWith("@/components/")) return { CallHistory: () => null, ClientForm: () => null, LastCall: () => null };
    if (id.startsWith("@/lib/")) return require(`../lib/${id.slice("@/lib/".length)}.ts`);
    return require(id);
  },
});

function render(whatsapp: string | null, isAdmin: boolean, initialTab: "ficha" | "llamadas") {
  const client: Client = {
    id: "patient", first_name: "Ana", last_name: "Torres", mobile: "987654321", whatsapp,
    email: null, description: null, is_priority: false, tags: [],
  };
  return renderToStaticMarkup(createElement(exports.PatientTabs!, {
    client, calls: [], today: "2026-12-07", isAdmin, initialTab,
  }));
}

for (const [isAdmin, tab] of [[true, "ficha"], [true, "llamadas"], [false, "llamadas"]] as const) {
  test(`WhatsApp is visible for ${isAdmin ? "admin" : "worker"} in ${tab}`, () => {
    const html = render("912 345 678", isAdmin, tab);
    assert.match(html, /WhatsApp:.*912 345 678/);
    assert.match(html, /<a[^>]*href="https:\/\/wa.me\/51912345678"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>Abrir WhatsApp<\/a>/);
  });
}

for (const whatsapp of [null, "", "   "]) {
  test(`missing WhatsApp (${JSON.stringify(whatsapp)}) does not fall back to mobile`, () => {
    const html = render(whatsapp, false, "llamadas");
    assert.match(html, /Sin WhatsApp registrado/);
    assert.doesNotMatch(html, /wa\.me|Abrir WhatsApp|987654321/);
  });
}

test("international WhatsApp number is preserved and display whitespace is trimmed", () => {
  const html = render("  +51 912 345 678  ", true, "llamadas");
  assert.match(html, /href="https:\/\/wa.me\/51912345678"/);
  assert.match(html, /WhatsApp:.*\+51 912 345 678/);
  assert.doesNotMatch(html, /  \+51/);
});
