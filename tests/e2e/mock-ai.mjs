/** A stand-in AI server that speaks the chat-completions format. It lets the tests exercise the real request, streaming, checking and drawing code without a paid key. */
import http from "node:http";

const lineId = (text, words) => new RegExp(`^(L\\d+) \\[[^\\]]*\\] .*${words}`, "mi").exec(text)?.[1] ?? null;
const action = (o) => ({ type: "circle", line: null, phrase: null, box: null, to_line: null, to_box: null, text: null, color: "blue", cue: null, ...o });

const SERVICE_MODELS = {
  groq: ["openai/gpt-oss-120b", "whisper-large-v3", "qwen/qwen3.8-27b"], deepseek: ["deepseek-v4-pro", "deepseek-flash"],
  openrouter: ["anthropic/claude-sonnet-5.6", "google/gemini-3.8-flash", "qwen/qwen3.8-flash"],
};

export function startMockAi() {
  const state = { requests: [], mode: "ok", delay: 12 };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", async () => {
      // "/groq/v1/…", "/deepseek/…" and "/openrouter/v1/…" stand in for those services.
      const service = /^\/(groq|deepseek|openrouter)\//.exec(req.url)?.[1];
      if (service) {
        if (req.headers.authorization !== "Bearer good-key-01234567890123456789") { res.statusCode = 401; return res.end('{"error":{"message":"Invalid API Key"}}'); }
        if (req.url.endsWith("/key")) return res.end('{"data":{}}');
        if (req.url.includes("/models")) return res.end(JSON.stringify({ data: SERVICE_MODELS[service].map((id) => ({ id })) }));
      }
      if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "mock-tutor" }] }));
      const r = JSON.parse(body);
      const last = r.messages.at(-1);
      const text = typeof last.content === "string" ? last.content : last.content.find((c) => c.type === "text").text;
      const images = typeof last.content === "string" ? [] : last.content.filter((c) => c.type === "image_url").map((c) => c.image_url.url);
      state.requests.push({ system: r.messages[0].content, text, images, turns: r.messages.length, schema: r.response_format?.json_schema?.schema, service, raw: r });
      if (state.mode === "daily") { res.statusCode = 429; return res.end('{"error":{"message":"Rate limit reached on requests per day (RPD): Limit 100"}}'); }
      if (state.mode === "too-big") { res.statusCode = 413; return res.end('{"error":{"message":"Request too large on tokens per minute (TPM): Limit 8000, Requested 9100"}}'); }
      if (state.mode === "401") { res.statusCode = 401; return res.end("{}"); }
      if (state.mode === "429") { res.statusCode = 429; return res.end("{}"); }
      if (state.mode === "credits") { res.statusCode = 429; return res.end('{"error":{"code":"insufficient_quota"}}'); }
      const props = Object.keys((r.response_format.json_schema?.schema ?? JSON.parse(r.messages[0].content.split("matching this JSON Schema:\n")[1])).properties);
      const pub = lineId(text, "Public key \\(e"), priv = lineId(text, "Private key \\(d"), enc = lineId(text, "Encrypt$");
      const [, w, h] = /to (\d+),(\d+) at the bottom right/.exec(text) ?? [];
      const steps = [
        { speech: "Okay, let's go through this slowly. This is the public key, the one you can share with anyone.", basis: "slide", actions: [action({ line: pub, box: pub ? null : { x1: w * 0.1, y1: h * 0.1, x2: w * 0.4, y2: h * 0.3 }, color: "yellow", cue: "public key" })] },
        { speech: "When someone wants to send you a secret message, they use that key here, to encrypt it.", basis: "slide", actions: [action({ type: "arrow", line: pub, box: pub ? null : { x1: 0, y1: 0, x2: 50, y2: 50 }, to_line: enc, to_box: enc ? null : { x1: w / 2, y1: h / 2, x2: w * 0.6, y2: h * 0.6 }, color: "blue", cue: "use that key" }), action({ type: "highlight", line: enc, box: enc ? null : { x1: w / 2, y1: h / 2, x2: w * 0.6, y2: h * 0.6 }, cue: "encrypt it" }), action({ type: "circle", line: "L999" })] },
        { speech: "And this is the private key. A padlock is a good picture: anyone can snap it shut, only you can open it.", basis: "extra", actions: [action({ type: "rectangle", line: priv, box: priv ? null : { x1: w * 0.6, y1: h * 0.1, x2: w * 0.9, y2: h * 0.3 }, color: "peach", cue: "private key" }), action({ type: "label", line: priv, box: priv ? null : { x1: w * 0.6, y1: h * 0.1, x2: w * 0.9, y2: h * 0.3 }, text: "keep this secret", color: "peach", cue: "only you" })] },
      ];
      const quiz = [{ kind: "choice", question: "Which key encrypts a message to Alice?", options: ["Alice's private key", "Alice's public key", "Your private key", "A shared key"], correct_option: 1, answer: "Alice's public key", explanation: "Anyone may use the public key.", slide: 3 }, { kind: "short", question: "Why can the public key be shared?", options: [], correct_option: -1, answer: "It cannot decrypt.", explanation: "Only the private key decrypts.", slide: 3 }];
      const out = state.mode === "garbage" ? "I would rather write a poem." : JSON.stringify(
        props.includes("ok") ? { ok: true } : props.includes("questions") ? { questions: quiz } : props.includes("verdict") ? { verdict: "partly", feedback: "Good start. Say what the public key cannot do." }
        : props.includes("reply") ? { reply: `Think of an open padlock you hand out. (You asked: ${/Student: (.*)$/s.exec(text)?.[1]})`, basis: "extra", steps: steps.slice(0, 1), offer_quiz: /quiz/i.test(text.split("Student:")[1]) } : { steps, ask: "Want me to show you an example?" });
      if (!r.stream) return res.end(JSON.stringify({ choices: [{ message: { content: out }, finish_reason: "stop" }], usage: { prompt_tokens: 1200, completion_tokens: 300 } }));
      res.setHeader("content-type", "text/event-stream");
      const size = 60;
      for (let i = 0; i < out.length; i += size) {
        if (state.mode === "drop" && i > out.length / 2) return res.destroy();
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: out.slice(i, i + size) } }] })}\n\n`);
        await new Promise((r) => setTimeout(r, state.delay));
      }
      res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1200, completion_tokens: 300 } })}\n\ndata: [DONE]\n\n`);
    });
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ state, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } })));
}
