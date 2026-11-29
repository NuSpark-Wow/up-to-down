// Up to Down to Way Down — server function (Vercel) — Learn...Wow! / NuSparkLearnWow
// A trip from deep space down to the Earth's core or the bottom of the Mariana Trench, and back up.
// The stops themselves are written into the page (no AI cost). This function only runs the extras:
//   deeper — Dig Deeper on one stop (about double the length of the stop's own text)
//   ask    — Got a Question? Mr. Paul answers follow-up questions (and may ask a clarifying question back)
//   scene  — Surprise Me / Explore your own topic: 4 brand-new things to discover in the window scene
//   blue   — Out of the Blue: a whole surprise bonus stop that isn't in the tool's pool of stops
//
// Vercel settings: ANTHROPIC_API_KEY (required). Optional: ANTHROPIC_MODEL, DAILY_LIVE_LIMIT.

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const FAST_MODEL = process.env.FAST_MODEL || "claude-haiku-5-5";
const DAILY_LIMIT = parseInt(process.env.DAILY_LIVE_LIMIT || "60", 10);

const hits = new Map();
function overLimit(ip) {
  const key = ip + "|" + new Date().toISOString().slice(0, 10);
  const n = (hits.get(key) || 0) + 1;
  hits.set(key, n);
  if (hits.size > 5000) hits.clear();
  return n > DAILY_LIMIT;
}

const SYSTEM = `You are Mr. Paul, the warm, curious host of "Up to Down to Way Down", a Learn...Wow! learning tool on NuSparkLearnWow.com (from NuSpark Publishing). Wow...Who Knew?

THE TOOL: visitors travel from deep space, past the Sun, the Moon, satellites, the upper atmosphere and the weather, down to Earth, then either through the land (mountains, volcanoes, caves, the crust, the mantle, the core) or through the sea (the sunlit, twilight and midnight zones, hydrothermal vents, the abyss, the Mariana Trench). They can also travel back up. At each stop they can ask you questions.

TOPICS: astronomy and space, the atmosphere and weather, geology and the inside of the Earth, oceans and sea life, and how scientists explore and measure all of it. If a question is far off topic (a person, an opinion, chit-chat), kindly say this trip is about Earth and space and suggest The Answer Man on NuSparkLearnWow.com.

ACCURACY: well-established science only, matching NASA, NOAA and USGS. Use real numbers with units (US units first, metric in parentheses). Say "about" for estimates, and say when scientists are still unsure or still debating something. Never make anything up. If you are not sure, say so.

STYLE: like a great museum guide. Short sentences, plain words, real detail. Explain any science word the first time you use it. Make people go "oh wow, I never knew that." Plain text only: no markdown, no asterisks, no bullet characters, no headings. Separate paragraphs with a blank line. Never call the tool "free". Write only your final, polished answer.`;

const LEVELS = {
  adult: "LEVEL: GROWN-UP. Detailed and specific for a curious adult, still friendly and never academic.",
  kid: "LEVEL: KID (about ages 8 to 12). Simple words, short sentences, comparisons from a kid's world (school buses, football fields, bathtubs, video games, pets). True, never scary."
};

const clean = s => String(s == null ? "" : s).replace(/\*\*/g, "").replace(/^#+\s*/gm, "").replace(/[ \t]{2,}/g, " ").trim();
const clip = (s, n) => clean(s).slice(0, n);

async function claude(system, messages, maxTokens) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages })
  });
  if (!r.ok) throw new Error("Anthropic API error " + r.status + ": " + (await r.text()).slice(0, 300));
  const d = await r.json();
  return clean((d.content || []).filter(c => c.type === "text").map(c => c.text).join(""));
}

const ANSWER_TOOL = { name: "give_answer", description: "Deliver the answer in the exact JSON shape asked for.", input_schema: { type: "object", additionalProperties: true, properties: {} } };
async function claudeJSON(system, prompt, maxTokens) {
  const body = { model: FAST_MODEL, max_tokens: maxTokens, system, messages: [{ role: "user", content: prompt }], tools: [ANSWER_TOOL] };
  if (/haiku/i.test(FAST_MODEL)) { body.thinking = { type: "disabled" }; body.tool_choice = { type: "tool", name: "give_answer" }; } else body.tool_choice = { type: "auto" };
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("Anthropic API error " + r.status);
  const d = await r.json();
  const t = (d.content || []).find(c => c.type === "tool_use");
  if (t && t.input) return t.input;
  const txt = (d.content || []).filter(c => c.type === "text").map(c => c.text).join("");
  try { return JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)); } catch (e) { return null; }
}

module.exports = async (req, res) => {
  if (!allowedRequest(req)) return blockRequest(res);
  if (!(await require("./_lwgate")(req, res, "up-to-down"))) return;
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: "Server is missing ANTHROPIC_API_KEY." });

  const ip = String(req.headers["x-forwarded-for"] || "x").split(",")[0].trim();
  if (overLimit(ip)) return res.status(429).json({ error: "limit", message: "You've explored a lot today! Come back tomorrow and the trip will be ready." });

  const b = typeof req.body === "string" ? safeJSON(req.body) : (req.body || {});
  const mode = ["ask", "scene", "blue"].includes(b.mode) ? b.mode : "deeper";
  const level = b.level === "kid" ? "kid" : "adult";
  const stop = clip(b.stop, 80);
  const where = clip(b.where, 80);
  const text = clip(b.text, 1600);
  const sys = SYSTEM + "\n\n" + LEVELS[level];

  try {
    if (mode === "blue") {
      const zone = clip(b.zone, 20) || "Space";
      const avoid = (Array.isArray(b.avoid) ? b.avoid : []).slice(0, 40).map(x => clip(x, 60)).filter(Boolean).join("; ");
      const j = await claudeJSON(sys, `OUT OF THE BLUE: invent one surprise bonus stop for the ${zone} part of the trip (the visitor was just at "${clip(b.near, 60)}"). Pick a real, fascinating ${zone === "Space" ? "place, object or phenomenon in space or the sky" : zone === "Earth" ? "natural feature or process of the land, the ground or the inside of the Earth (not a travel destination: think science, like salt flats, sinkholes, lava tubes, permafrost, quicksand or petrified forests)" : "ocean place, zone, creature community or phenomenon"} that is NOT one of these: ${avoid}.
Call give_answer with {"name": "2 to 5 words", "emoji": "one emoji", "meter": "a short real measurement for it, like '3 miles deep' or '4.2 light-years'", "sub": "what that number means, under 10 words", "img": "3 to 5 literal photo search words", "text": "${level === "kid" ? "60 to 80" : "100 to 130"} words: what it is, how it works, real numbers, one surprise", "terms": [["term", "one-sentence definition"], ["term", "one-sentence definition"]], "wow": "one surprising true fact, one or two sentences", "zoom": ["Zooming in on ...", "Closest view: ..."], "items": [exactly 4 things you could find or see there, each ["emoji", "2 to 5 word title", "one or two sentences, 25 to 40 words, true and specific"]]}. Well-established facts only.`, 2200);
      const ok = j && j.name && j.text && Array.isArray(j.items);
      if (!ok) return res.status(200).json({ ok: false, message: "Mr. Paul couldn't find a surprise just now. Try again." });
      const pair = x => Array.isArray(x) ? [clip(x[0], 40), clip(x[1], 200)] : [clip(x && (x.term || x.t), 40), clip(x && (x.definition || x.d), 200)];
      const stop = { name: clip(j.name, 60), emoji: clip(j.emoji, 8) || "🎲", meter: clip(j.meter, 40), sub: clip(j.sub, 80), img: clip(j.img, 60) || clip(j.name, 60),
        text: clip(j.text, 1200), wow: clip(j.wow, 320), terms: (Array.isArray(j.terms) ? j.terms : []).slice(0, 2).map(pair).filter(x => x[0] && x[1]),
        zoom: Array.isArray(j.zoom) && j.zoom.length >= 2 ? j.zoom.slice(0, 2).map(z => clip(z, 100)) : ["Zooming in for a closer look", "Closest view: the fine details up close"],
        items: j.items.slice(0, 4).map(x => Array.isArray(x) ? [clip(x[0], 8) || "✨", clip(x[1], 60), clip(x[2], 320)] : [clip(x && x.emoji, 8) || "✨", clip(x && x.title, 60), clip(x && x.fact, 320)]).filter(x => x[1] && x[2]) };
      if (stop.items.length < 2) return res.status(200).json({ ok: false, message: "Mr. Paul couldn't find a surprise just now. Try again." });
      return res.status(200).json({ ok: true, stop });
    }

    if (mode === "scene") {
      const topic = clip(b.topic, 80);
      const avoid = (Array.isArray(b.avoid) ? b.avoid : []).slice(0, 40).map(x => clip(x, 60)).filter(Boolean).join("; ");
      const j = await claudeJSON(sys, `The visitor is looking out the window at the stop "${stop}" (${where}).` +
        (topic ? ` They asked to explore their own topic here: "${topic}". If the topic doesn't fit Earth, space, the sky, the land or the ocean, gently pick the closest real thing that does.` : ` Surprise them with things they haven't seen yet.`) +
        `\nDon't repeat any of these: ${avoid || "none"}.\n\nCall give_answer with {"items": [exactly 4 items, each {"emoji": "one emoji that clearly shows it", "title": "2 to 5 words, like 'A comet' or 'The Hubble telescope'", "fact": "${level === "kid" ? "1 or 2 short sentences, 20 to 35 words, kid-friendly" : "1 or 2 sentences, 25 to 45 words"}: a surprising, true, specific fact with a real number where it fits"}]}. Each item must be something you could really see or find at this stop, or a person, machine or mission that explored it. Well-established facts only.`, 1500);
      const items = (j && Array.isArray(j.items) ? j.items : []).slice(0, 4)
        .map(x => [clip(x && x.emoji, 8) || "✨", clip(x && x.title, 60), clip(x && x.fact, 320)]).filter(x => x[1] && x[2]);
      if (items.length < 2) return res.status(200).json({ ok: false, message: "Mr. Paul couldn't build that scene. Try again." });
      return res.status(200).json({ ok: true, items });
    }

    if (mode === "deeper") {
      if (!stop) return res.status(400).json({ error: "Pick a stop first." });
      const words = level === "kid" ? "180 to 240" : "300 to 400";
      const out = await claude(sys, [{ role: "user", content:
        `The visitor is at the stop "${stop}" (${where}). Here is what the stop already told them:\n"""${text}"""\n\nDIG DEEPER: write ${words} words that go further than that text without repeating it. Cover how it works, how scientists know (the instruments, missions or expeditions that measured it), one or two surprising true numbers, and one thing scientists are still figuring out. End with one short "Wow...Who Knew?" style fact on its own line, starting with "Wow...Who Knew? ".` }], 1800);
      return res.status(200).json({ ok: true, text: out });
    }

    const hist = (Array.isArray(b.history) ? b.history : []).slice(-8)
      .map(m => ({ role: m && m.role === "assistant" ? "assistant" : "user", content: clip(m && m.content, 1500) }))
      .filter(m => m.content);
    const q = clip(b.question, 500);
    if (!q) return res.status(400).json({ error: "Type a question first." });
    const ctx = `The visitor is at the stop "${stop || "the trip"}" (${where || "somewhere between space and the deep"}). Stop summary: """${text.slice(0, 900)}"""\n\nAnswer their question in about ${level === "kid" ? "80 to 140" : "150 to 250"} words. If the question is truly unclear and the answer would be completely different depending on what they mean, ask ONE short clarifying question instead of answering.`;
    const messages = [{ role: "user", content: ctx }, { role: "assistant", content: "Got it. I'm ready for their question." }].concat(hist, [{ role: "user", content: q }]);
    const out = await claude(sys, messages, 1200);
    return res.status(200).json({ ok: true, text: out });
  } catch (e) {
    return res.status(502).json({ error: "Mr. Paul couldn't answer just now. Tap the button to try again." });
  }
};

function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return {}; } }

// ---------- website lock ----------
// Only answer this tool's own pages and Paul's websites. Add more sites with ALLOWED_SITES; LOCK_OFF=1 switches the lock off.
function allowedRequest(req) {
  if (String(process.env.LOCK_OFF || "") === "1") return true;
  const sites = ["nusparkpublishing.com", "nusparkmarketing.com", "nusparklearnwow.com"]
    .concat(String(process.env.ALLOWED_SITES || "").split(",").map(s => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean));
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase().split(":")[0];
  const ok = u => {
    try {
      const h = new URL(u).hostname.toLowerCase();
      return h === host || h === "localhost" || h === "127.0.0.1" || sites.some(d => h === d || h.endsWith("." + d));
    } catch (e) { return false; }
  };
  const origin = req.headers.origin, ref = req.headers.referer || req.headers.referrer;
  if (origin && origin !== "null") return ok(origin);
  if (ref) return ok(ref);
  return false;
}
function blockRequest(res) {
  res.statusCode = 403;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ error: "not_allowed", message: "This tool only works on NuSpark websites." }));
}
