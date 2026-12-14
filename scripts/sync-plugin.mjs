#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(__dirname, "..");

const ITEMS = [
  "scripts",
  "rules",
  "skills",
  "hooks.json",
  "mcp_config.json",
  "plugin.json",
  "CHANGELOG.md",
  "README.md"
];

function parseArgs(argv) {
  const opts = { check: false, target: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") {
      opts.check = true;
    } else if (arg === "--target" && argv[i + 1]) {
      opts.target = path.resolve(argv[++i]);
    } else if (arg === "-h" || arg === "--help") {
      console.log("Usage: node scripts/sync-plugin.mjs [--check] [--target <dir>]");
      process.exit(0);
    }
  }
  return opts;
}

function getDefaultPluginDir() {
  if (process.env.CODEMODE_PLUGIN_DIR) {
    return path.resolve(process.env.CODEMODE_PLUGIN_DIR);
  }
  const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
  return path.join(home, ".gemini", "config", "plugins", "codemode");
}

function listFilesRecursive(dir, baseDir = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, baseDir));
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).replace(/\\/g, "/"));
    }
  }
  return out.sort();
}

function diffItem(srcPath, dstPath, label) {
  const diffs = [];
  if (!fs.existsSync(dstPath)) {
    return [`MISSING: ${dstPath}`];
  }
  const srcStat = fs.statSync(srcPath);
  const dstStat = fs.statSync(dstPath);
  if (srcStat.isDirectory() !== dstStat.isDirectory()) {
    return [`TYPE_MISMATCH: ${label}`];
  }
  if (!srcStat.isDirectory()) {
    const a = fs.readFileSync(srcPath);
    const b = fs.readFileSync(dstPath);
    if (!a.equals(b)) {
      diffs.push(`DIFF: ${label}`);
    }
    return diffs;
  }

  const srcFiles = listFilesRecursive(srcPath);
  const dstFiles = listFilesRecursive(dstPath);
  const srcSet = new Set(srcFiles);
  const dstSet = new Set(dstFiles);

  for (const rel of srcFiles) {
    if (!dstSet.has(rel)) {
      diffs.push(`MISSING: ${label}/${rel}`);
      continue;
    }
    const a = fs.readFileSync(path.join(srcPath, rel));
    const b = fs.readFileSync(path.join(dstPath, rel));
    if (!a.equals(b)) {
      diffs.push(`DIFF: ${label}/${rel}`);
    }
  }
  for (const rel of dstFiles) {
    if (!srcSet.has(rel)) {
      diffs.push(`EXTRA: ${label}/${rel}`);
    }
  }
  return diffs;
}

function syncItem(srcPath, dstPath) {
  const stat = fs.statSync(srcPath);
  if (stat.isDirectory()) {
    fs.rmSync(dstPath, { recursive: true, force: true });
    fs.cpSync(srcPath, dstPath, { recursive: true, force: true });
  } else {
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.copyFileSync(srcPath, dstPath);
  }
}

const opts = parseArgs(process.argv.slice(2));
const pluginDir = opts.target || getDefaultPluginDir();

if (opts.check) {
  const allDiffs = [];
  for (const item of ITEMS) {
    const src = path.join(repoDir, item);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(pluginDir, item);
    allDiffs.push(...diffItem(src, dst, item));
  }
  if (allDiffs.length > 0) {
    for (const line of allDiffs) {
      console.error(line);
    }
    console.error(`Plugin out of sync (${allDiffs.length} difference${allDiffs.length === 1 ? "" : "s"}). Run: node scripts/sync-plugin.mjs`);
    process.exit(1);
  }
  console.log(`OK: ${pluginDir} matches ${repoDir}`);
  process.exit(0);
}

fs.mkdirSync(pluginDir, { recursive: true });
for (const item of ITEMS) {
  const src = path.join(repoDir, item);
  if (!fs.existsSync(src)) continue;
  const dst = path.join(pluginDir, item);
  syncItem(src, dst);
}
console.log(`Synced ${repoDir} -> ${pluginDir}`);
