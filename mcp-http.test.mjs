import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

// the real server: the health check needs no token, /mcp without a token answers 401 JSON with the OAuth pointer
test("GET /mcp/health and POST /mcp without a token", async () => {
  const dir = await mkdtemp(join(tmpdir(), "salesdesk-mcp-http-"));
  const port = 3197, base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: new URL(".", import.meta.url),
    env: { ...process.env, PORT: String(port), CRM_DB: join(dir, "test.sqlite"), RELEASE_TAG: "test-release" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Server startup timeout")), 15000);
      child.stdout.on("data", (d) => { if (String(d).includes("Salesdesk CRM:")) { clearTimeout(timer); resolve(); } });
      child.once("exit", (code) => { clearTimeout(timer); reject(Error("Server exited " + code)); });
    });
    const health = await fetch(base + "/mcp/health");
    assert.equal(health.status, 200);
    assert.match(health.headers.get("cache-control") || "", /no-store/);
    const h = await health.json();
    assert.equal(h.status, "ok"); assert.equal(h.db, "ok"); assert.equal(h.release, "test-release");
    assert.match(h.version, /^\d+\.\d+\.\d+$/); assert.ok(h.uptimeSeconds >= 0);
    const rpc = await fetch(base + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    assert.equal(rpc.status, 401);
    assert.match(rpc.headers.get("www-authenticate") || "", /resource_metadata=/);
    assert.match(rpc.headers.get("content-type") || "", /json/);
  } finally {
    if (child.exitCode === null) { const done = once(child, "exit"); child.kill("SIGTERM"); await done; }
    await rm(dir, { recursive: true, force: true });
  }
});
