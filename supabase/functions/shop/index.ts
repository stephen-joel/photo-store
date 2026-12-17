// One function, three jobs: start checkout, show a paid order, receive Paystack webhooks.
// verify_jwt is off because buyers are guests; every job authenticates itself.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const PAYSTACK = Deno.env.get("PAYSTACK_SECRET_KEY") ?? "";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function paystack(path: string, init: RequestInit = {}) {
  const r = await fetch("https://api.paystack.co" + path, {
    ...init,
    headers: { Authorization: `Bearer ${PAYSTACK}`, "Content-Type": "application/json" },
  });
  return await r.json();
}

// Marks an order paid only if Paystack's amount and currency match what we asked for.
async function settle(tx: { status: string; reference: string; amount: number; currency: string }) {
  if (tx.status !== "success" || !UUID.test(tx.reference)) return;
  const { data: o } = await db.from("orders").select("amount,currency,status").eq("id", tx.reference).maybeSingle();
  if (!o || o.status === "paid" || tx.amount !== o.amount || tx.currency !== o.currency) return;
  const { error } = await db.from("orders")
    .update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", tx.reference);
  if (error) throw error;
}

async function signatureOk(raw: string, signature: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(PAYSTACK),
    { name: "HMAC", hash: "SHA-512" }, false, ["verify"]);
  const bytes = new Uint8Array((signature.match(/../g) ?? []).map((h) => parseInt(h, 16)));
  return crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(raw));
}

async function checkout(body: any) {
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 200) return json({ error: "Enter a valid email address." }, 400);
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  const wanted = new Map<string, string>();
  for (const i of items) {
    if (UUID.test(i?.id) && ["personal", "commercial"].includes(i?.licence)) wanted.set(i.id, i.licence);
  }
  if (!wanted.size) return json({ error: "Your cart is empty." }, 400);

  const { data: s } = await db.from("settings").select("site_url").single();
  if (!PAYSTACK || !s?.site_url) return json({ error: "Payments are not switched on yet." }, 503);

  const { data: photos, error } = await db.from("photos")
    .select("id,price_personal,price_commercial").in("id", [...wanted.keys()]).eq("published", true);
  if (error) throw error;
  if (photos.length !== wanted.size) return json({ error: "A photo in your cart is no longer for sale. Remove it and try again." }, 409);

  const lines = photos.map((p) => {
    const licence = wanted.get(p.id)!;
    return { photo_id: p.id, licence, price: licence === "commercial" ? p.price_commercial : p.price_personal };
  });
  const amount = lines.reduce((n, l) => n + l.price, 0);
  const { data: order, error: e1 } = await db.from("orders").insert({ email, amount }).select().single();
  if (e1) throw e1;
  const { error: e2 } = await db.from("order_items").insert(lines.map((l) => ({ ...l, order_id: order.id })));
  if (e2) throw e2;

  const callback = `${s.site_url.replace(/\/+$/, "")}/success.html?order=${order.id}&token=${order.access_token}`;
  const res = await paystack("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email, amount, currency: "KES", reference: order.id,
      callback_url: callback, channels: ["mobile_money", "card"],
    }),
  });
  if (!res.status) return json({ error: "The payment provider refused the request. Try again shortly." }, 502);
  return json({ url: res.data.authorization_url });
}

async function showOrder(body: any) {
  if (!UUID.test(body.order) || !UUID.test(body.token)) return json({ error: "This download link is not valid." }, 400);
  const find = () => db.from("orders").select("status").eq("id", body.order).eq("access_token", body.token).maybeSingle();
  let { data: o } = await find();
  if (!o) return json({ error: "This download link is not valid." }, 404);
  if (o.status !== "paid" && PAYSTACK) {
    const res = await paystack(`/transaction/verify/${body.order}`);
    if (res.status) await settle(res.data);
    ({ data: o } = await find());
  }
  if (o?.status !== "paid") return json({ paid: false });

  const { data: lines, error } = await db.from("order_items")
    .select("licence, photos(title, photo_files(original_path))").eq("order_id", body.order);
  if (error) throw error;
  const files = await Promise.all(lines.map(async (l: any) => {
    const f = Array.isArray(l.photos.photo_files) ? l.photos.photo_files[0] : l.photos.photo_files;
    const name = `${l.photos.title.replace(/[^\p{L}\p{N} _-]/gu, "")}.${f.original_path.split(".").pop()}`;
    const { data } = await db.storage.from("originals").createSignedUrl(f.original_path, 3600, { download: name });
    return { title: l.photos.title, licence: l.licence, url: data?.signedUrl };
  }));
  return json({ paid: true, files });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  try {
    const raw = await req.text();
    const signature = req.headers.get("x-paystack-signature");
    if (signature) {
      if (!PAYSTACK || !(await signatureOk(raw, signature))) return json({ error: "Bad signature." }, 401);
      const event = JSON.parse(raw);
      if (event.event === "charge.success") await settle(event.data);
      return json({ received: true });
    }
    const body = JSON.parse(raw);
    if (body.action === "checkout") return await checkout(body);
    if (body.action === "order") return await showOrder(body);
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong on our side. Try again." }, 500);
  }
});
