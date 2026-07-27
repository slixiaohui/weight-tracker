interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

interface EntryRow {
  id: string;
  date: string;
  weight: number;
  created_at: number;
  updated_at: number;
}

interface ProfileRow {
  height_cm: number | null;
  target_weight: number | null;
  updated_at: number;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 校验并归一化一条记录的输入 */
function parseEntryInput(body: unknown): { date: string; weight: number } | string {
  if (typeof body !== "object" || body === null) return "请求体格式不对";
  const { date, weight } = body as Record<string, unknown>;

  if (typeof date !== "string" || !DATE_RE.test(date)) return "日期格式必须是 YYYY-MM-DD";
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date)
    return "日期不是一个真实存在的日期";

  const w = typeof weight === "number" ? weight : Number(weight);
  if (!Number.isFinite(w) || w <= 0 || w > 500) return "体重需要在 0–500 kg 之间";

  return { date, weight: Math.round(w * 100) / 100 };
}

async function loadState(db: D1Database) {
  const [entries, profile] = await Promise.all([
    db
      .prepare("SELECT id, date, weight, created_at, updated_at FROM entries ORDER BY date ASC, created_at ASC")
      .all<EntryRow>(),
    db.prepare("SELECT height_cm, target_weight, updated_at FROM profile WHERE id = 1").first<ProfileRow>(),
  ]);

  return {
    entries: entries.results ?? [],
    profile: {
      heightCm: profile?.height_cm ?? null,
      targetWeight: profile?.target_weight ?? null,
    },
  };
}

// 接口无鉴权：任何知道这个 URL 的人都能读写数据，这是刻意的取舍
async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB;
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/state" && method === "GET") {
    return json(await loadState(db));
  }

  if (path === "/api/entries" && method === "POST") {
    const parsed = parseEntryInput(await request.json().catch(() => null));
    if (typeof parsed === "string") return json({ error: parsed }, 400);

    const now = Date.now();
    await db
      .prepare("INSERT INTO entries (id, date, weight, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), parsed.date, parsed.weight, now, now)
      .run();

    return json(await loadState(db), 201);
  }

  const entryMatch = path.match(/^\/api\/entries\/([A-Za-z0-9-]+)$/);
  if (entryMatch) {
    const id = entryMatch[1];

    if (method === "PATCH") {
      const parsed = parseEntryInput(await request.json().catch(() => null));
      if (typeof parsed === "string") return json({ error: parsed }, 400);

      const res = await db
        .prepare("UPDATE entries SET date = ?, weight = ?, updated_at = ? WHERE id = ?")
        .bind(parsed.date, parsed.weight, Date.now(), id)
        .run();
      if (!res.meta.changes) return json({ error: "记录不存在" }, 404);

      return json(await loadState(db));
    }

    if (method === "DELETE") {
      const res = await db.prepare("DELETE FROM entries WHERE id = ?").bind(id).run();
      if (!res.meta.changes) return json({ error: "记录不存在" }, 404);

      return json(await loadState(db));
    }
  }

  if (path === "/api/profile" && method === "PUT") {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ error: "请求体格式不对" }, 400);

    const readOptional = (value: unknown, max: number, label: string): number | null | string => {
      if (value === null || value === undefined || value === "") return null;
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n) || n <= 0 || n > max) return `${label}超出合理范围`;
      return Math.round(n * 100) / 100;
    };

    const heightCm = readOptional(body.heightCm, 300, "身高");
    if (typeof heightCm === "string") return json({ error: heightCm }, 400);
    const targetWeight = readOptional(body.targetWeight, 500, "目标体重");
    if (typeof targetWeight === "string") return json({ error: targetWeight }, 400);

    await db
      .prepare(
        `INSERT INTO profile (id, height_cm, target_weight, updated_at) VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET height_cm = excluded.height_cm,
                                       target_weight = excluded.target_weight,
                                       updated_at = excluded.updated_at`,
      )
      .bind(heightCm, targetWeight, Date.now())
      .run();

    return json(await loadState(db));
  }

  return json({ error: "接口不存在" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        console.error("api error", err);
        return json({ error: "服务器出错了" }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
