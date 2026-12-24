import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const stores = JSON.parse(readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "stores.json"),
  "utf8"
));

export function matchStore(url) {
  const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  return stores.find((store) => host === store.hostname || host.endsWith(`.${store.hostname}`));
}

export async function readRobotsPolicy(url) {
  const robotsUrl = new URL("/robots.txt", url).href;
  try {
    const response = await fetch(robotsUrl, { signal: AbortSignal.timeout(6000) });
    if (response.status === 404 || response.status === 410) return { allowed: true, delayMs: 2500 };
    if (!response.ok) return { allowed: false, delayMs: 5000, reason: `robots.txt returned HTTP ${response.status}.` };
    const text = await response.text();
    const groups = [];
    let group = null;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.split("#", 1)[0].trim();
      if (!line) {
        if (group?.hasDirective) group = null;
        continue;
      }
      const separator = line.indexOf(":");
      if (separator < 0) continue;
      const key = line.slice(0, separator).trim().toLowerCase();
      const value = line.slice(separator + 1).trim();
      if (key === "user-agent") {
        if (!group || group.hasDirective) {
          group = { agents: [], directives: [], hasDirective: false };
          groups.push(group);
        }
        group.agents.push(value.toLowerCase());
      } else if (group && (key === "allow" || key === "disallow" || key === "crawl-delay")) {
        group.hasDirective = true;
        group.directives.push({ key, value });
      }
    }
    const exactGroups = groups.filter((candidate) => candidate.agents.some((agent) => agent && "mycartpricebot".startsWith(agent)));
    const longestAgent = Math.max(0, ...exactGroups.flatMap((candidate) => candidate.agents.filter((agent) => agent && "mycartpricebot".startsWith(agent)).map((agent) => agent.length)));
    const matching = longestAgent
      ? exactGroups.filter((candidate) => candidate.agents.some((agent) => agent.length === longestAgent))
      : groups.filter((candidate) => candidate.agents.includes("*"));
    const parsedUrl = new URL(url);
    const requestPath = parsedUrl.pathname + parsedUrl.search;
    const rules = matching.flatMap((candidate) => candidate.directives.filter(({ key, value }) => (key === "allow" || key === "disallow") && value && ruleMatches(requestPath, value)));
    const winner = rules.sort((left, right) => right.value.length - left.value.length || (left.key === "allow" ? -1 : 1))[0];
    const crawlDelay = matching.flatMap((candidate) => candidate.directives)
      .filter((directive) => directive.key === "crawl-delay")
      .map((directive) => Number(directive.value)).filter(Number.isFinite);
    return { allowed: winner?.key !== "disallow", delayMs: Math.max(1000, crawlDelay.length ? Math.max(...crawlDelay) * 1000 : 2500) };
  } catch {
    return { allowed: false, delayMs: 5000, reason: "Could not verify robots.txt." };
  }
}

function ruleMatches(requestPath, rule) {
  const endAnchored = rule.endsWith("$");
  const body = endAnchored ? rule.slice(0, -1) : rule;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*");
  try { return new RegExp(`^${escaped}${endAnchored ? "$" : ""}`).test(requestPath); }
  catch { return requestPath.startsWith(rule); }
}
