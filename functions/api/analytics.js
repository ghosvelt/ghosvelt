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

    const deviceId = String(body?.device_id || "").trim();
    if (!deviceId || deviceId.length < 16 || deviceId.length > 128) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid device_id" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS }
      });
    }

    // Extract real client IP and country from Cloudflare headers
    const rawIp =
      request.headers.get("CF-Connecting-IP") ||
      request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
      "Не определён";

    const country =
      request.headers.get("CF-IPCountry") ||
      request.cf?.country ||
      "—";

    const payload = {
      p_device_id: deviceId,
      p_ip_address: String(rawIp).slice(0, 64),
      p_country: String(country).slice(0, 16),
      p_device: String(body?.device || "Неизвестно").slice(0, 32),
      p_os_browser: String(body?.os_browser || "Неизвестно").slice(0, 64),
      p_elapsed_seconds: Math.max(0, Math.min(60, Math.floor(Number(body?.elapsed_seconds) || 0))),
      p_action_text: body?.action_text ? String(body.action_text).slice(0, 160) : null,
      p_is_new_visit: Boolean(body?.is_new_visit)
    };

    const sbResponse = await fetch(`${SUPABASE_URL}/rest/v1/rpc/record_visitor_v2`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify(payload)
    });

    if (!sbResponse.ok) {
      const errText = await sbResponse.text();
      return new Response(JSON.stringify({ ok: false, error: errText }), {
        status: 502,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS }
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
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
