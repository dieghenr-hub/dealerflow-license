import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

function generateLicenseKey(): string {
  return "DF-" + crypto.randomBytes(8).toString("hex").toUpperCase();
}

export async function POST(req: NextRequest) {
  const secret = process.env.TICTO_WEBHOOK_SECRET;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Servidor nao configurado" }, { status: 500 });
  }

  const { searchParams } = new URL(req.url);
  const providedSecret =
    req.headers.get("x-ticto-secret") ||
    req.headers.get("x-webhook-token") ||
    searchParams.get("secret") ||
    "";
  if (providedSecret !== secret) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });

  let payload: Record<string, unknown>;
  try { payload = (await req.json()) as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "JSON invalido" }, { status: 400 }); }

  const statusRaw = String(payload.status ?? payload.event ?? payload.transaction_status ?? "").toLowerCase();
  const customerObj = typeof payload.customer === "object" && payload.customer !== null ? (payload.customer as Record<string, unknown>) : {};
  const email = String(payload.email ?? customerObj.email ?? payload.buyer_email ?? "").trim().toLowerCase();
  const rawProduct = String(payload.product_slug ?? payload.product_name ?? payload.offer_name ?? "core").toLowerCase();
  const purchasedModule = rawProduct.includes("bump") ? "bump" : "core";

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const isRefund = ["refund", "reembols", "chargeback", "cancel"].some((t) => statusRaw.includes(t));
  const isApproved = ["approved", "paid", "aprovad", "completed"].some((t) => statusRaw.includes(t));

  if (isRefund) {
    const providedKey = String(payload.license_key ?? payload.key ?? "").trim();
    if (providedKey) await supabase.from("licenses").update({ status: "revoked" }).eq("key", providedKey);
    else if (email) await supabase.from("licenses").update({ status: "revoked" }).eq("email", email);
    return NextResponse.json({ ok: true, action: "revoked" });
  }

  if (isApproved) {
    const nowMs = Date.now();
    const oneYearMs = 365 * 24 * 60 * 60 * 1000;
    const trialMs = 7 * 24 * 60 * 60 * 1000;

    if (email) {
      const { data: existing } = await supabase
        .from("licenses")
        .select("id, key, products, expires_at")
        .eq("email", email)
        .maybeSingle();

      if (existing) {
        const currentProducts: string[] = Array.isArray(existing.products) ? existing.products : ["core"];
        const updatedProducts = Array.from(new Set([...currentProducts, purchasedModule]));
        const currentExpMs = existing.expires_at ? new Date(existing.expires_at).getTime() : 0;
        const baseMs = Number.isFinite(currentExpMs) && currentExpMs > nowMs ? currentExpMs : nowMs;
        const newExpiresAt = new Date(baseMs + oneYearMs).toISOString();

        await supabase
          .from("licenses")
          .update({ products: updatedProducts, expires_at: newExpiresAt, status: "active" })
          .eq("id", existing.id);

        return NextResponse.json({
          ok: true,
          action: "renewed_1y",
          key: existing.key,
          products: updatedProducts,
          expires_at: newExpiresAt,
        });
      }
    }

    const newKey = generateLicenseKey();
    const expiresAt = new Date(nowMs + trialMs).toISOString();
    const { error } = await supabase.from("licenses").insert({
      key: newKey,
      email: email || null,
      products: [purchasedModule],
      expires_at: expiresAt,
      status: "active",
    });
    if (error) return NextResponse.json({ error: "Falha ao gravar licenca" }, { status: 500 });
    return NextResponse.json({ ok: true, action: "created", key: newKey, products: [purchasedModule], expires_at: expiresAt });
  }

  return NextResponse.json({ ok: true, action: "ignored", status: statusRaw });
}