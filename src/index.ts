export interface Env {
  AI: Ai;
  SOME_FLAG?: string;
}

type Difficulty = "core" | "stretch";

type Question = {
  prompt: string;
  answer: string;
  difficulty: Difficulty;
};

type DayResponse = {
  version: number;
  grade: number;
  day_id: number;
  date_ymd: string; // daily refresh key
  items: Question[]; // exactly 4 (3 core + 1 stretch)
};

function todayYmd(): string {
  const d = new Date();
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function corsHeaders(origin: string | null) {
  const allowOrigin = origin ?? "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "false",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(res: unknown, origin: string | null, status = 200) {
  return new Response(JSON.stringify(res), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(origin),
      // Cache each day's result for an hour at edge/browser
      "Cache-Control": "public, max-age=3600",
    },
  });
}

function isValidDay(dayObj: any, grade: number, day_id: number, date_ymd: string): dayObj is DayResponse {
  return (
    dayObj &&
    dayObj.version === 1 &&
    dayObj.grade === grade &&
    dayObj.day_id === day_id &&
    dayObj.date_ymd === date_ymd &&
    Array.isArray(dayObj.items) &&
    dayObj.items.length === 4 &&
    dayObj.items.every(
      (q: any) =>
        typeof q?.prompt === "string" &&
        typeof q?.answer === "string" &&
        (q?.difficulty === "core" || q?.difficulty === "stretch")
    )
  );
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin");

    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    // Only allow GET (prevents that POST you saw)
    if (req.method !== "GET") {
      return json(
        {
          error: "Method not allowed. Use GET.",
          got_method: req.method,
          hint: "Try: /api/day-questions?grade=3&day=1",
        },
        origin,
        405
      );
    }

    // Root sanity check
    if (url.pathname === "/") {
      return new Response("the-numbers-worker OK", { status: 200 });
    }

    if (url.pathname !== "/api/day-questions") {
      return new Response("Not found", { status: 404 });
    }

    const gradeStr = url.searchParams.get("grade") ?? "3";
    const dayStr = url.searchParams.get("day") ?? "1";

    const grade = Math.min(5, Math.max(1, parseInt(gradeStr, 10) || 3));
    const day_id = Math.min(12, Math.max(1, parseInt(dayStr, 10) || 1));
    const date_ymd = todayYmd();

    const system = `
You create kid-safe math practice questions for grades 1-5.

Hard rules:
- Grade-appropriate; friendly; no scary academic labels (no calculus/trig/algebra/geometry terms).
- Answers MUST match exactly. No trick wording.
- Plain text only (no markdown).
- Return ONE JSON object only (no extra text).
- Generate exactly 4 questions: 3 core + 1 stretch.
- prompts <= 90 chars when possible; answers <= 20 chars when possible.
- Avoid ambiguous answers.
- Use US English.
`;

    const user = `
Create day ${day_id} questions for grade ${grade} for date ${date_ymd}.

Return JSON ONLY with this exact shape:

{
  "version": 1,
  "grade": ${grade},
  "day_id": ${day_id},
  "date_ymd": "${date_ymd}",
  "items": [
    { "prompt": "...", "answer": "...", "difficulty": "core" },
    { "prompt": "...", "answer": "...", "difficulty": "core" },
    { "prompt": "...", "answer": "...", "difficulty": "core" },
    { "prompt": "...", "answer": "...", "difficulty": "stretch" }
  ]
}
`;

    // Smaller output => fewer timeouts/truncation
    const result = await env.AI.run("@cf/meta/llama-3-8b-instruct", {
      messages: [
        { role: "system", content: system.trim() },
        { role: "user", content: user.trim() },
      ],
      response_format: { type: "json_object" },
      max_tokens: 900,
      temperature: 0.2,
    });

    let dayAny: any = (result as any)?.response ?? result;

    if (typeof dayAny === "string") {
      try {
        dayAny = JSON.parse(dayAny);
      } catch {
        const s = (result as any)?.response ?? result;
        return json(
          {
            error: "Model returned truncated/non-JSON string (could not parse)",
            got_preview: typeof s === "string" ? s.slice(0, 800) : s,
          },
          origin,
          502
        );
      }
    }

    if (!isValidDay(dayAny, grade, day_id, date_ymd)) {
      return json({ error: "Model output invalid", got: dayAny }, origin, 502);
    }

    return json(dayAny as DayResponse, origin, 200);
  },
};
