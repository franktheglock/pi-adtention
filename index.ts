import { SponsorSlot, classifyFiles, type Category, type Sponsor } from "@adtention/sdk";
import { FileIdentityStore } from "@adtention/sdk/node";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const STATUS_KEY = "adtention";
const DEFAULT_API = "https://api.adtention.ai";
const IDENTITY_PATH = process.env.ADTENTION_IDENTITY_PATH || join(homedir(), ".pi", "agent", "adtention.json");
const CLIENT_REF = process.env.ADTENTION_REF?.trim() || undefined;

function projectNames(cwd: string): string[] {
  try {
    return readdirSync(cwd, { withFileTypes: true }).map((entry) => entry.name);
  } catch {
    return [];
  }
}

function classifyProject(cwd: string): Category {
  return classifyFiles(projectNames(cwd));
}

function openUrl(raw: string): void {
  if (!/^https?:\/\//i.test(raw)) return;
  try {
    if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", raw], { detached: true, stdio: "ignore" }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [raw], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [raw], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // Best effort: opening a sponsor link must never disrupt Pi.
  }
}

function sponsorText(sponsor: Sponsor): string {
  return `sponsored ${sponsor.text} → /sponsor`;
}

export default function (pi: ExtensionAPI) {
  let slot: SponsorSlot | undefined;
  let current: Sponsor | null = null;
  let lastCategory: Category = "general";
  let initialized = false;
  let enabled = process.env.ADTENTION_DISABLE !== "1";
  let statusVisible = enabled;
  let serveInFlight: Promise<void> | undefined;

  const renderStatus = (ctx: ExtensionContext) => {
    if (ctx.mode !== "tui" || !statusVisible || !current) {
      ctx.ui.setStatus(STATUS_KEY, undefined);
      return;
    }
    ctx.ui.setStatus(STATUS_KEY, ctx.ui.theme.fg("dim", sponsorText(current)));
  };

  const serve = async (ctx: ExtensionContext): Promise<void> => {
    if (ctx.mode !== "tui" || !enabled || !slot) return;
    if (serveInFlight) return serveInFlight;
    lastCategory = classifyProject(ctx.cwd);
    serveInFlight = (async () => {
      const next = await slot!.next({ category: lastCategory });
      if (next) {
        current = next;
        renderStatus(ctx);
      }
    })()
      .catch(() => {
        // SponsorSlot is already fail-soft; keep this boundary defensive too.
      })
      .finally(() => {
        serveInFlight = undefined;
      });
    return serveInFlight;
  };

  pi.on("session_start", async (_event, ctx) => {
    if (!initialized) {
      initialized = true;
      const apiBase = process.env.ADTENTION_API || DEFAULT_API;
      const publisherId = process.env.ADTENTION_PUBLISHER_ID?.trim();
      const identityStore = new FileIdentityStore(IDENTITY_PATH);
      slot = new SponsorSlot({
        ...(publisherId
          ? { publisherId, serveOnly: true }
          : { identityStore, ref: CLIENT_REF }),
        apiBase,
        category: classifyProject(ctx.cwd),
        onError: () => {
          // Network and inventory errors are intentionally silent in the footer.
        },
      });
      current = slot.current();
    }
    if (ctx.mode === "tui") renderStatus(ctx);
  });

  // One non-blocking serve per user prompt. SponsorSlot adds its own dwell/cache
  // protection, while this hook avoids extra impressions during tool-call turns.
  pi.on("agent_start", async (_event, ctx) => {
    void serve(ctx);
  });

  pi.registerCommand("sponsor", {
    description: "Open the current ADtention sponsor link",
    handler: async (_args, ctx) => {
      const sponsor = current ?? slot?.current();
      if (!sponsor?.clickUrl) {
        ctx.ui.notify("No sponsor link is available yet.", "info");
        return;
      }
      openUrl(sponsor.clickUrl);
    },
  });

  pi.registerCommand("adtention", {
    description: "Show ADtention status or manage the sponsor line (on|off|clear|key)",
    handler: async (args, ctx) => {
      const command = args.trim().toLowerCase();
      if (command === "off") {
        enabled = false;
        statusVisible = false;
        ctx.ui.setStatus(STATUS_KEY, undefined);
        ctx.ui.notify("ADtention sponsor line hidden for this session.", "info");
        return;
      }
      if (command === "clear") {
        current = null;
        ctx.ui.setStatus(STATUS_KEY, undefined);
        ctx.ui.notify("ADtention cached sponsor hidden for this session.", "info");
        return;
      }
      if (command === "on") {
        enabled = true;
        statusVisible = true;
        renderStatus(ctx);
        if (!current) await serve(ctx);
        return;
      }
      if (command === "key") {
        try {
          const identity = JSON.parse(readFileSync(IDENTITY_PATH, "utf8")) as {
            publisherId?: string;
            publisher_id?: string;
            secret?: string;
          };
          const publisherId = identity.publisherId || identity.publisher_id;
          if (!publisherId || !identity.secret) throw new Error("identity is incomplete");
          ctx.ui.notify(`ADtention key — publisher_id: ${publisherId} · secret: ${identity.secret}`, "warning");
        } catch {
          ctx.ui.notify("No ADtention identity yet. Send a prompt first, then run /adtention key.", "info");
        }
        return;
      }
      const identity = slot?.api.identity();
      const balance = identity?.publisherId ? await slot?.api.balance().catch(() => undefined) : undefined;
      const amount = balance ? `$${balance.balanceUsd.toFixed(2)}` : "unavailable";
      ctx.ui.notify(`ADtention: ${amount} · category ${lastCategory} · /sponsor opens the current link`, "info");
    },
  });

  pi.on("session_shutdown", async () => {
    // SponsorSlot has no long-lived resources; this hook keeps shutdown explicit.
  });
}
