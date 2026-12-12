const SUPABASE_URL = "https://panqwplywroorsdzixpf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_vyj2hi6-lUMmN7t6cwStVA_yqDVIHaY";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  try {
    const { request } = context;
    const body = await request.json();

    const deviceId = String(body?.p_device_id || body?.device_id || "").trim();
    if (!deviceId || deviceId.length < 6 || deviceId.length > 128) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid device_id" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS }
      });
    }

    const cfIp =
      request.headers.get("CF-Connecting-IP") ||
      request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
      "";

    let ipv4 = String(body?.p_ipv4 || "").trim();
    let ipv6 = String(body?.p_ipv6 || "").trim();
    if (cfIp) {
      if (cfIp.includes(":") && !ipv6) ipv6 = cfIp;
      if (!cfIp.includes(":") && !ipv4) ipv4 = cfIp;
    }

    const country = String(body?.p_country || request.headers.get("CF-IPCountry") || request.cf?.country || "Неизвестно").slice(0, 64);
    const city = String(body?.p_city || request.cf?.city || "").slice(0, 64);
    const isp = String(body?.p_isp || request.cf?.asOrganization || "").slice(0, 128);

    const payload = {
      p_device_id: deviceId.slice(0, 128),
      p_fingerprint: String(body?.p_fingerprint || deviceId).slice(0, 128),
      p_ipv4: ipv4.slice(0, 64),
      p_ipv6: ipv6.slice(0, 64),
      p_country: country,
      p_city: city,
      p_isp: isp,
      p_device: String(body?.p_device || "Неизвестно").slice(0, 32),
      p_os_browser: String(body?.p_os_browser || "Неизвестно").slice(0, 64),
      p_action: String(body?.p_action || "").slice(0, 160),
      p_add_seconds: Math.max(0, Math.min(30, Math.floor(Number(body?.p_add_seconds) || 0))),
      p_is_bot: Boolean(body?.p_is_bot),
      p_bot_reason: body?.p_bot_reason ? String(body.p_bot_reason).slice(0, 64) : null
    };

    const sbResponse = await fetch(`${SUPABASE_URL}/rest/v1/rpc/track_visitor_event`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify(payload)
    });

    const text = await sbResponse.text();
    if (!sbResponse.ok) {
      return new Response(JSON.stringify({ ok: false, error: text }), {
        status: 502,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS }
      });
    }

    return new Response(text, {
      status: 200,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS }
    });
  } catch (error) {
    return new Response(JSON.stringify({ ok: false, error: String(error?.message || error) }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS }
    });
  }
}
