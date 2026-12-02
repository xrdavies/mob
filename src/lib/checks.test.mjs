import test from "node:test";
import assert from "node:assert/strict";
import { isMac, machineChecks, macPermissions, permissionSummary, problems, transport } from "./checks.ts";

const mac = {
  screenRecording: { ok: true },
  accessibility: { ok: false, detail: "grant Accessibility" },
  localNetwork: { ok: true, detail: "lets the live view and the agent reach devices on this network" },
  files: { ok: false, unknown: true },
  display: { ok: true, detail: "unlocked and awake" },
  claude: { ok: false, detail: "not logged in" },
  actuation: { ok: false, detail: "mcp missing" },
};
const linux = { screenRecording: { ok: true, detail: "not needed on Linux" }, accessibility: { ok: true, detail: "not needed on Linux" } };

test("permissions show for Macs only, in a fixed order", () => {
  assert.ok(isMac(mac));
  assert.ok(!isMac(linux) && !isMac(undefined));
  assert.deepEqual(macPermissions(linux), []);
  const rows = macPermissions(mac);
  assert.deepEqual(rows.map((r) => [r.key, r.state]), [["screenRecording", "ok"], ["accessibility", "missing"], ["localNetwork", "ok"], ["files", "unknown"]]);
  assert.equal(permissionSummary(rows), "2 of 4 allowed");
  assert.equal(permissionSummary(rows.map((r) => ({ ...r, state: "ok" }))), "all 4 allowed");
});

test("a missing agent is not a problem of the computer", () => {
  const health = { checks: { ...mac, claude: { ok: false }, codex: { ok: false } }, agents: [{ name: "claude", label: "Claude Code" }] };
  assert.deepEqual(Object.keys(machineChecks(health)), Object.keys(mac).filter((k) => k !== "claude" && k !== "codex"));
  assert.equal(problems(health).some((p) => p.key === "claude" || p.key === "codex"), false);
});

test("problems list only failing checks, labelled, with where to fix them", () => {
  const got = problems({ checks: mac, agents: [{ name: "claude", label: "Claude Code" }] });
  assert.deepEqual(got.map((p) => [p.key, p.label, p.place]), [
    ["accessibility", "Accessibility", "permissions"],
    ["actuation", "Desktop actuation", "computer"],
  ]);
  assert.deepEqual(problems({ checks: linux }), []);
});

test("transport says how the address is protected", () => {
  assert.equal(transport("https://office.example.ts.net"), "encrypted (HTTPS)");
  assert.equal(transport("http://office.tail1.ts.net:8080"), "encrypted by Tailscale");
  assert.equal(transport("http://100.111.221.110:8080"), "encrypted by Tailscale");
  assert.equal(transport("http://192.168.1.5:8080"), "not encrypted");
});
