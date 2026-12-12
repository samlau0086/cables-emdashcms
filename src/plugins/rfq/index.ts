import { definePlugin } from "emdash";

type RfqInput = {
  name?: unknown;
  email?: unknown;
  company?: unknown;
  quantity?: unknown;
  product?: unknown;
  message?: unknown;
  website?: unknown;
  consent?: unknown;
};

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export function createPlugin() {
  return definePlugin({
    id: "zhichengxin-rfq",
    version: "1.0.1",
    displayName: "Zhichengxin RFQ",
    description: "Accepts public quotation requests and stores them as private drafts.",
    capabilities: ["content:write"],
    routes: {
      submit: {
        public: true,
        methods: ["POST"],
        request: { body: "json", maxBytes: 12_000 },
        handler: async (ctx) => {
          const origin = ctx.request.headers.get("origin");
          if (origin && origin !== new URL(ctx.request.url).origin) {
            return { ok: false, code: "ORIGIN_REJECTED" };
          }

          const body = ctx.input as RfqInput;
          if (!body || typeof body !== "object") {
            return { ok: false, code: "INVALID_INPUT" };
          }
          if (text(body.website, 200)) return { ok: true };
          if (body.consent !== true) return { ok: false, code: "CONSENT_REQUIRED" };

          const name = text(body.name, 100);
          const email = text(body.email, 200);
          const company = text(body.company, 150);
          const quantity = text(body.quantity, 60);
          const product = text(body.product, 160);
          const message = text(body.message, 5000);
          if (
            name.length < 1 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            message.length < 10
          ) {
            return { ok: false, code: "INVALID_INPUT" };
          }

          if (ctx.requestMeta.ip) {
            const digest = await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(ctx.requestMeta.ip),
            );
            const ipKey = Array.from(new Uint8Array(digest), (byte) =>
              byte.toString(16).padStart(2, "0"),
            ).join("");
            const key = `rate:${ipKey}`;
            const now = Date.now();
            let allowed = false;
            for (let attempt = 0; attempt < 3; attempt += 1) {
              const current = await ctx.kv.getVersioned<number[]>(key);
              const recent = (current?.value ?? []).filter((time) => now - time < 600_000);
              if (recent.length >= 3) return { ok: false, code: "RATE_LIMITED" };
              const result = await ctx.kv.compareAndSet(key, current?.revision ?? null, [
                ...recent,
                now,
              ]);
              if (result.applied) {
                allowed = true;
                break;
              }
            }
            if (!allowed) return { ok: false, code: "RATE_LIMITED" };
          }

          const submittedAt = new Date().toISOString();
          if (!ctx.content?.create) throw new Error("RFQ content storage is unavailable");
          const entry = await ctx.content.create("rfqs", {
            title: `${name} - ${submittedAt.slice(0, 10)}`,
            name,
            email,
            company,
            quantity,
            product,
            message,
            follow_up_status: "new",
            submitted_at: submittedAt,
          });

          return { ok: true, id: entry.id };
        },
      },
    },
  });
}
