import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { BRAND, SUPABASE_URL, SUPABASE_KEY } from "./config.js";

export const db = createClient(SUPABASE_URL, SUPABASE_KEY);
export const $ = (s, el = document) => el.querySelector(s);
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const money = (cents) => "KES " + (cents / 100).toLocaleString("en-KE");
export const previewUrl = (p) => p.sample ? p.preview_path : db.storage.from("previews").getPublicUrl(p.preview_path).data.publicUrl;

// Storage can be blocked in private windows, so every access is guarded.
export const cart = {
  get() { try { return JSON.parse(localStorage.getItem("cart")) || []; } catch { return []; } },
  set(v) { try { localStorage.setItem("cart", JSON.stringify(v)); } catch {} badge(); },
  add(id, licence) { this.set([...this.get().filter((i) => i.id !== id), { id, licence }]); },
  remove(id) { this.set(this.get().filter((i) => i.id !== id)); },
};

export async function shop(payload) {
  const { data, error } = await db.functions.invoke("shop", { body: payload });
  if (error) {
    const body = await error.context?.json?.().catch(() => null);
    throw new Error(body?.error || "Could not reach the store. Check your connection and try again.");
  }
  return data;
}

// Drawn stand-ins shown only until the first real photo is published.
function frame(top, bottom, sun, ridge) {
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/><circle cx="820" cy="300" r="90" fill="${sun}"/><path d="M0 ${ridge}L260 ${ridge - 130}L520 ${ridge + 20}L830 ${ridge - 170}L1200 ${ridge - 30}V800H0Z" fill="#0f2a43" opacity=".8"/><path d="M0 ${ridge + 110}Q400 ${ridge + 20} 700 ${ridge + 120}T1200 ${ridge + 80}V800H0Z" fill="#071726"/></svg>`);
}
export const SAMPLES = [
  ["Sample: evening ridge", "Landscape", "#31527a", "#f2a65a", "#ffe1a8", 560],
  ["Sample: cold morning", "Landscape", "#9fb8c8", "#e8eef0", "#ffffff", 520],
  ["Sample: red hour", "Travel", "#5b2a4e", "#e4572e", "#ffcf8a", 590],
  ["Sample: still water", "Nature", "#1f6f78", "#bfe3d0", "#f4f9e9", 540],
  ["Sample: dry season", "Travel", "#c98b3f", "#f3d9a4", "#fff3d1", 610],
  ["Sample: blue night", "Nature", "#071726", "#31527a", "#dfe9f3", 500],
].map(([title, category, a, b, c, r], i) => ({ id: "sample-" + i, sample: true, title, category, location: "", description: "A drawn placeholder. Publish your first photo in the studio and these disappear.", preview_path: frame(a, b, c, r), price_personal: 150000, price_commercial: 900000, featured: i < 3 }));

let catalogue;
export function photos() {
  return (catalogue ??= db.from("photos").select("*").eq("published", true).order("created_at", { ascending: false })
    .then(({ data, error }) => { if (error) throw new Error("The gallery could not load. Refresh to try again."); return data.length ? data : SAMPLES; }));
}

export const card = (p) => `<a class="frame" href="photo.html?id=${esc(p.id)}">
  <img src="${esc(previewUrl(p))}" alt="${esc(p.title)}" loading="lazy">
  <span><strong>${esc(p.title)}</strong><em>from ${money(p.price_personal)}</em></span></a>`;

function badge() { const n = $("#count"); if (n) n.textContent = cart.get().length; }

const here = location.pathname.split("/").pop() || "index.html";
const link = (href, label) => `<a href="${href}"${here === href ? ' aria-current="page"' : ""}>${label}</a>`;
document.body.insertAdjacentHTML("afterbegin", `<header><a class="brand" href="index.html">${esc(BRAND)}</a>
  <nav>${link("gallery.html", "Gallery")}${link("licence.html", "Licences")}${link("about.html", "About")}${link("contact.html", "Contact")}<a class="cart" href="cart.html">Cart <b id="count">0</b></a></nav></header>`);
document.body.insertAdjacentHTML("beforeend", `<footer><p>© ${new Date().getFullYear()} ${esc(BRAND)}. All photographs are protected.</p><p>${link("licence.html", "Licence terms")} ${link("admin.html", "Studio sign in")}</p></footer>`);
document.title = document.title.replace("{brand}", BRAND);
badge();
