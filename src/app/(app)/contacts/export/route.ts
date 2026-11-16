import { getCurrentStaff } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { EXPORT_PART_SIZE, buildVCardBatch, exportFileName, exportParts } from "@/lib/vcard";

/** Patients that can be saved on a phone: they have a mobile or a WhatsApp number. */
const HAS_PHONE = "mobile.not.is.null,whatsapp.not.is.null";

/**
 * Bulk contact export for Android / Google Contacts (admin only).
 * - `GET /contacts/export` → `{ total, parts, partSize }`
 * - `GET /contacts/export?part=N` → the N-th .vcf file with up to 1,000 patients (insertion order).
 * Downloading a part marks its patients as "contacto descargado" (earlier dates are kept).
 */
export async function GET(request: Request) {
  const staff = await getCurrentStaff();
  if (staff?.role !== "admin") return new Response("No autorizado.", { status: 403 });

  const supabase = await createClient();
  const part = Number(new URL(request.url).searchParams.get("part"));

  if (!part) {
    const { count, error } = await supabase.from("clients").select("id", { count: "exact", head: true }).or(HAS_PHONE);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    const total = count ?? 0;
    return Response.json({ total, parts: exportParts(total), partSize: EXPORT_PART_SIZE });
  }

  if (!Number.isInteger(part) || part < 1) return new Response("Parte no válida.", { status: 400 });
  const from = (part - 1) * EXPORT_PART_SIZE;
  const { data, error } = await supabase
    .from("clients")
    .select("record_number, first_name, last_name, mobile, whatsapp")
    .or(HAS_PHONE)
    .order("record_number", { ascending: true })
    .range(from, from + EXPORT_PART_SIZE - 1);
  if (error) return new Response("No se pudieron cargar los pacientes.", { status: 500 });
  if (!data?.length) return new Response("Esa parte no existe.", { status: 404 });

  // The part is a contiguous record_number range, so mark it by range instead of listing 1,000 ids.
  await supabase
    .from("clients")
    .update({ contact_saved_at: new Date().toISOString() })
    .or(HAS_PHONE)
    .gte("record_number", data[0].record_number)
    .lte("record_number", data[data.length - 1].record_number)
    .is("contact_saved_at", null);

  const body = buildVCardBatch(data.map((c) => ({ ...c, email: null })));
  return new Response(body, {
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(part)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
