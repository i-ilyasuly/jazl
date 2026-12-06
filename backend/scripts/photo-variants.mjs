// Калибрлеуге «жаман» нұсқалар жасайды (жазу, бұлыңғыр, қараңғы, жарық, коллаж, кіші, тым кең, скриншот): node scripts/photo-variants.mjs <қалта>
import sharp from "sharp";
const D = (process.argv[2] ?? ".").replace(/\/?$/, "/"); // суреттер қалтасы (coffee_0..3.jpg бар)
const base = (f) => sharp(D + f).rotate().resize(1600, 1200, { fit: "cover" });
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);
await base("coffee_0.jpg").composite([{ input: svg(1600, 1200, `<rect x="0" y="40" width="1600" height="190" fill="#e11" opacity=".9"/><text x="60" y="170" font-size="120" font-family="sans-serif" font-weight="700" fill="#fff">СКИДКА 50%  +7 701 555 12 34</text><text x="60" y="1130" font-size="70" font-family="sans-serif" fill="#fff" stroke="#000" stroke-width="2">@best_coffee_almaty</text>`) }]).jpeg({ quality: 90 }).toFile(D + "bad_text_overlay.jpg");
await base("coffee_1.jpg").blur(30).jpeg({ quality: 90 }).toFile(D + "bad_blur.jpg");
await base("coffee_2.jpg").modulate({ brightness: 0.12 }).jpeg({ quality: 90 }).toFile(D + "bad_dark.jpg");
await base("coffee_3.jpg").modulate({ brightness: 2.6 }).linear(1.2, 60).jpeg({ quality: 90 }).toFile(D + "bad_bright.jpg");
const tiles = await Promise.all(["coffee_0.jpg", "coffee_1.jpg", "coffee_2.jpg", "coffee_3.jpg"].map((f) => sharp(D + f).rotate().resize(800, 600, { fit: "cover" }).jpeg().toBuffer()));
await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#fff" } }).composite(tiles.map((t, i) => ({ input: t, left: (i % 2) * 800, top: Math.floor(i / 2) * 600 }))).jpeg({ quality: 90 }).toFile(D + "bad_collage.jpg");
await sharp(D + "coffee_0.jpg").resize(800, 600).jpeg().toFile(D + "bad_small.jpg");
await sharp(D + "coffee_0.jpg").rotate().resize(3600, 1200, { fit: "cover" }).jpeg().toFile(D + "bad_wide.jpg");
// скриншот сияқты: интерфейс + мәтін
await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#f2f2f7" } }).composite([{ input: svg(1600, 1200, `<rect x="80" y="80" width="1440" height="120" rx="24" fill="#fff"/><text x="120" y="160" font-size="56" font-family="sans-serif" fill="#111">Settings · Notifications · Wi-Fi</text><rect x="80" y="240" width="1440" height="120" rx="24" fill="#fff"/><text x="120" y="320" font-size="56" font-family="sans-serif" fill="#111">Battery 87%   12:41</text><rect x="80" y="400" width="1440" height="700" rx="24" fill="#fff"/><text x="120" y="500" font-size="56" font-family="sans-serif" fill="#111">Order #4821 — 2 items — 4 500 KZT</text>`) }]).jpeg().toFile(D + "bad_screenshot.jpg");
console.log("ok");
