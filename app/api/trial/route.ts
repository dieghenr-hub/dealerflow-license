import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

function generateLicenseKey(): string {
  return "DF-" + crypto.randomBytes(8).toString("hex").toUpperCase();
}

export async function POST(req: NextRequest) {
  const trialSecret = process.env.TRIAL_SECRET || process.env.TICTO_WEBHOOK_SECRET;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!trialSecret || !supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Servidor nao configurado" }, { status: 500 });
  }

  const provided = req.headers.get("x-trial-secret") || new URL(req.url).searchParams.get("secret") || "";
  if (provided !== trialSecret) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "JSON invalido" }, { status: 400 }); }

  const email = String(body.email ?? "").trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "Email obrigatorio" }, { status: 400 });

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: existing } = await supabase
    .from("licenses")
    .select("key, expires_at, status")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ ok: true, action: "existing", key: existing.key, expires_at: existing.expires_at, status: existing.status });
  }

  const newKey = generateLicenseKey();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("licenses").insert({
    key: newKey,
    email,
    products: ["core"],
    expires_at: expiresAt,
    status: "active",
  });
  if (error) return NextResponse.json({ error: "Falha ao criar trial" }, { status: 500 });
  return NextResponse.json({ ok: true, action: "created", key: newKey, expires_at: expiresAt });
}