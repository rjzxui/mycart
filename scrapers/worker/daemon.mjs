import cron from "node-cron";
import { runDailyUpdate } from "./schedule.mjs";

let running = false;
let stopping = false;

async function execute(source) {
  if (running || stopping) return;
  running = true;
  console.info(`Starting ${source} price refresh.`);
  try {
    await runDailyUpdate();
    console.info(`${source} price refresh finished.`);
  } catch (error) {
    console.error(`${source} price refresh failed:`, error?.stack || error);
  } finally {
    running = false;
  }
}

const task = cron.schedule("15 2 * * *", () => execute("daily"), { timezone: "UTC" });
console.info("Dedicated MyCart worker is running; daily refresh is scheduled for 02:15 UTC.");
await execute("startup catch-up");

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.info(`Stopping MyCart worker after ${signal}.`);
  task.stop();
  while (running) await new Promise((resolve) => setTimeout(resolve, 250));
  process.exit(0);
}
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
