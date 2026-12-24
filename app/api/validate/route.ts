import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function plainText(body: string, status = 200) {
  return new NextResponse(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function formatDateYYYYMMDD(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return [y, m, d].join("-");
}

export async function GET(req: NextRequest) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return plainText("ERRO|CHAVE_INVALIDA", 500);

  const { searchParams } = new URL(req.url);
  const key = (searchParams.get("key") || "").trim();
  const loginRaw = (searchParams.get("login") || "").trim();
  const server = (searchParams.get("server") || "").trim();

  if (!key || !loginRaw || !/^\d+$/.test(loginRaw)) return plainText("ERRO|CHAVE_INVALIDA", 400);
  const login = Number(loginRaw);
  if (!Number.isSafeInteger(login) || login <= 0) return plainText("ERRO|CHAVE_INVALIDA", 400);

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: license, error } = await supabase
    .from("licenses")
    .select("id, key, mt5_login, mt5_server, activated_at, expires_at, status")
    .eq("key", key)
    .maybeSingle();

  if (error || !license || license.status === "revoked") return plainText("ERRO|CHAVE_INVALIDA", 200);

  const now = new Date();
  if (license.mt5_login === null || license.activated_at === null) {
    const expiresAt = license.expires_at
      ? new Date(license.expires_at)
      : new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const { error: updateError } = await supabase
      .from("licenses")
      .update({
        mt5_login: login,
        mt5_server: server || null,
        activated_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        status: "active",
      })
      .eq("id", license.id);

    if (updateError) return plainText("ERRO|CHAVE_INVALIDA", 500);
    if (now.getTime() > expiresAt.getTime()) return plainText("ERRO|EXPIRADA", 200);
    return plainText("OK|" + formatDateYYYYMMDD(expiresAt), 200);
  }

  if (Number(license.mt5_login) !== login) return plainText("ERRO|CONTA_DIFERENTE", 200);
  if (!license.expires_at) return plainText("ERRO|EXPIRADA", 200);

  const expiresDate = new Date(license.expires_at);
  if (now.getTime() > expiresDate.getTime()) return plainText("ERRO|EXPIRADA", 200);

  return plainText("OK|" + formatDateYYYYMMDD(expiresDate), 200);
}