import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXPORT_PART_SIZE,
  androidContactIntent,
  buildVCard,
  buildVCardBatch,
  contactPhone,
  exportFileName,
  exportParts,
  toE164,
  vcardFileName,
} from "./vcard.ts";

const base = { first_name: "Juan Carlos", last_name: "Pérez Ríos", mobile: "987654321", email: null };

test("builds a vCard 3.0 with CRLF line endings", () => {
  const card = buildVCard(base);
  assert.ok(card.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\n"));
  assert.ok(card.endsWith("END:VCARD\r\n"));
});

test("uses the name as-is, surnames in the family field", () => {
  const card = buildVCard(base);
  assert.match(card, /\r\nN:Pérez Ríos;Juan Carlos;;;\r\n/);
  assert.match(card, /\r\nFN:Juan Carlos Pérez Ríos\r\n/);
});

test("adds the Peruvian country code to 9-digit mobiles", () => {
  assert.match(buildVCard(base), /\r\nTEL;TYPE=CELL:\+51987654321\r\n/);
});

test("includes email only when present", () => {
  assert.doesNotMatch(buildVCard(base), /EMAIL/);
  assert.match(buildVCard({ ...base, email: "juan@mail.com" }), /\r\nEMAIL;TYPE=INTERNET:juan@mail\.com\r\n/);
});

test("escapes vCard special characters", () => {
  const card = buildVCard({ ...base, first_name: "Ana; María", last_name: "O,Neil\\X" });
  assert.match(card, /N:O\\,Neil\\\\X;Ana\\; María;;;/);
});

test("never leaks clinical description into the card", () => {
  const card = buildVCard({ ...base, description: "Endodoncia S/ 400" } as typeof base);
  assert.doesNotMatch(card, /Endodoncia/);
});

test("falls back to the phone number when the patient has no name", () => {
  const card = buildVCard({ ...base, first_name: "", last_name: "" });
  assert.match(card, /\r\nFN:987654321\r\n/);
});

test("toE164 normalizes common Peruvian formats", () => {
  assert.equal(toE164("987 654 321"), "+51987654321");
  assert.equal(toE164("+51 987654321"), "+51987654321");
  assert.equal(toE164("51987654321"), "+51987654321");
  assert.equal(toE164("012345678"), "012345678");
});

test("vcardFileName is ASCII-safe", () => {
  assert.equal(vcardFileName(base), "Juan-Carlos-Perez-Rios.vcf");
  assert.equal(vcardFileName({ ...base, first_name: "", last_name: "" }), "contacto.vcf");
});

test("uses WhatsApp as the phone when there is no mobile", () => {
  const card = buildVCard({ ...base, mobile: null, whatsapp: "912345678" });
  assert.match(card, /TEL;TYPE=CELL:\+51912345678\r\n/);
});

test("prefers the mobile over WhatsApp when both exist", () => {
  const card = buildVCard({ ...base, whatsapp: "912345678" });
  assert.match(card, /TEL;TYPE=CELL:\+51987654321\r\n/);
  assert.doesNotMatch(card, /912345678/);
});

test("contactPhone falls back to WhatsApp", () => {
  assert.equal(contactPhone({ mobile: null, whatsapp: "912345678" }), "912345678");
  assert.equal(contactPhone({ mobile: "987654321", whatsapp: "912345678" }), "987654321");
  assert.equal(contactPhone({ mobile: null, whatsapp: null }), null);
});

test("androidContactIntent opens the native insert-contact screen with name and +51 phone", () => {
  const href = androidContactIntent(base, "https://app.test/clients/1/vcf");
  assert.match(href, /^intent:#Intent;/);
  assert.match(href, /action=android\.intent\.action\.INSERT;/);
  assert.match(href, /type=vnd\.android\.cursor\.dir\/raw_contact;/);
  assert.match(href, /S\.name=Juan%20Carlos%20P%C3%A9rez%20R%C3%ADos;/);
  assert.match(href, /S\.phone=%2B51987654321;/);
  assert.match(href, /i\.phone_type=2;/);
  assert.match(href, /S\.browser_fallback_url=https%3A%2F%2Fapp\.test%2Fclients%2F1%2Fvcf;/);
  assert.match(href, /;end$/);
});

test("androidContactIntent falls back to WhatsApp and escapes ; and = in names", () => {
  const href = androidContactIntent({ ...base, first_name: "A;B=C", mobile: null, whatsapp: "912345678" }, "https://x/v");
  assert.match(href, /S\.phone=%2B51912345678;/);
  assert.match(href, /S\.name=A%3BB%3DC%20/);
});

test("buildVCardBatch joins one card per contact and skips contacts without a phone", () => {
  const batch = buildVCardBatch([
    { first_name: "Ana", last_name: "Torres", mobile: "987654321", whatsapp: null, email: null },
    { first_name: "Sin", last_name: "Telefono", mobile: null, whatsapp: null, email: null },
    { first_name: "Luis", last_name: "Rojas", mobile: null, whatsapp: "912345678", email: null },
  ]);
  assert.equal(batch.match(/BEGIN:VCARD/g)?.length, 2);
  assert.match(batch, /FN:Ana Torres\r\nTEL;TYPE=CELL:\+51987654321/);
  assert.match(batch, /FN:Luis Rojas\r\nTEL;TYPE=CELL:\+51912345678/);
  assert.doesNotMatch(batch, /Telefono/);
  assert.doesNotMatch(batch.replace(/\r\n/g, ""), /\n/);
});

test("exportParts splits contacts into files of 1,000", () => {
  assert.equal(EXPORT_PART_SIZE, 1000);
  assert.equal(exportParts(4270), 5);
  assert.equal(exportParts(1000), 1);
  assert.equal(exportParts(1001), 2);
  assert.equal(exportParts(0), 0);
});

test("exportFileName numbers each part", () => {
  assert.equal(exportFileName(1), "contactos-lumayo-parte-1.vcf");
  assert.equal(exportFileName(5), "contactos-lumayo-parte-5.vcf");
});
