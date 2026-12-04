// Funzione "nda-submit": riceve il certificato firmato dal sito, lo archivia
// e ne invia una copia a Dhomet (e, se attivo, anche a chi ha firmato).
//
// Segreti da impostare nel progetto (Lovable Cloud / Supabase → Secrets):
//   RESEND_API_KEY        chiave API di Resend (resend.com) per l'invio email
//   NDA_NOTIFY_TO         destinatario Dhomet, es. info@dhomet.com
//   NDA_FROM              mittente verificato, es. "Palazzo San Gaudenzio <riservato@dhomet.com>"
//   NDA_COPY_TO_SIGNER    "true" per inviare una copia anche a chi firma (facoltativo)
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY sono già disponibili nelle funzioni.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Metodo non consentito" }, 405);

  let d: Record<string, string>;
  try { d = await req.json(); } catch { return json({ error: "JSON non valido" }, 400); }

  // controlli minimi
  const required = ["id", "nome", "cf", "email", "luogo", "firma_png", "certificato_html"];
  const missing = required.filter((k) => !d[k] || String(d[k]).trim() === "");
  if (missing.length) return json({ error: "Campi mancanti: " + missing.join(", ") }, 400);
  if (!/^PSG-\d{8}-[A-Z0-9]{4,10}$/.test(d.id)) return json({ error: "Codice non valido" }, 400);
  if (!/^data:image\/png;base64,/.test(d.firma_png)) return json({ error: "Firma non valida" }, 400);
  if (d.certificato_html.length > 400_000 || d.firma_png.length > 600_000) return json({ error: "Dati troppo grandi" }, 413);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  const { error: dbError } = await supabase.from("nda_signatures").insert({
    id: d.id, nome: d.nome, cf: d.cf, societa: d.societa || null, ruolo: d.ruolo || null,
    email: d.email, telefono: d.telefono || null, luogo: d.luogo,
    data_firma: d.data || null, ora_firma: d.ora || null, firmato_il: d.firmato_il || null,
    firma_png: d.firma_png, certificato_html: d.certificato_html,
    pagina: d.pagina || null, user_agent: d.user_agent || null, ip,
  });
  if (dbError) return json({ error: "Archiviazione non riuscita", detail: dbError.message }, 500);

  // invio email con Resend
  const key = Deno.env.get("RESEND_API_KEY");
  const to = Deno.env.get("NDA_NOTIFY_TO") || "info@dhomet.com";
  const from = Deno.env.get("NDA_FROM") || "Palazzo San Gaudenzio <onboarding@resend.dev>";
  const copyToSigner = (Deno.env.get("NDA_COPY_TO_SIGNER") || "").toLowerCase() === "true";
  let sent = false;
  if (key) {
    const recipients = copyToSigner ? [to, d.email] : [to];
    const intro = `<p style="font-family:Arial,sans-serif;font-size:14px">Nuovo impegno di riservatezza firmato per <b>Palazzo San Gaudenzio</b>.<br>
      <b>${d.nome}</b>${d.societa ? " — " + d.societa : ""} · ${d.email}${d.telefono ? " · " + d.telefono : ""}<br>
      Codice <b>${d.id}</b> · ${d.luogo}, ${d.data ?? ""} ${d.ora ?? ""}</p><hr>`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: recipients, reply_to: d.email,
        subject: `Impegno di riservatezza firmato ${d.id} — ${d.nome}`,
        html: intro + d.certificato_html,
        attachments: [
          { filename: `Impegno_riservatezza_${d.id}.html`, content: b64(d.certificato_html) },
          { filename: `Firma_${d.id}.png`, content: d.firma_png.replace(/^data:image\/png;base64,/, "") },
        ],
      }),
    });
    sent = res.ok;
    if (sent) await supabase.from("nda_signatures").update({ email_inviata: true }).eq("id", d.id);
  }
  return json({ ok: true, id: d.id, email_inviata: sent });
});
