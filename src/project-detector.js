import fs from "fs-extra";
import path from "node:path";

const NEXTJS_SCAN_DIRS = [
  "app",
  "pages",
  "src",
  "components",
  "lib",
  "hooks",
  "services",
  "utils",
  "features",
  "modules",
];

const REACT_SCAN_DIRS = ["src"];

export async function detectProjectType(projectRoot) {
  const result = {
    type: "unknown",
    scanDirs: [],
    apiRouteDirs: [],
    framework: "unknown",
  };

  const pkgPath = path.join(projectRoot, "package.json");
  let pkg = null;
  if (await fs.pathExists(pkgPath)) {
    try {
      pkg = await fs.readJson(pkgPath);
    } catch {}
  }

  const deps = pkg
    ? { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
    : {};

  const hasNext = !!deps.next || (await hasNextConfig(projectRoot));
  const hasReact = !!deps.react;
  const hasVite = !!deps.vite;

  const hasAppDir = await fs.pathExists(path.join(projectRoot, "app"));
  const hasPagesDir = await fs.pathExists(path.join(projectRoot, "pages"));
  const hasSrcApp = await fs.pathExists(path.join(projectRoot, "src", "app"));
  const hasSrcPages = await fs.pathExists(
    path.join(projectRoot, "src", "pages")
  );

  if (hasNext) {
    result.framework = "next";

    if ((hasAppDir || hasSrcApp) && (hasPagesDir || hasSrcPages)) {
      result.type = "nextjs-hybrid";
    } else if (hasAppDir || hasSrcApp) {
      result.type = "nextjs-app";
    } else if (hasPagesDir || hasSrcPages) {
      result.type = "nextjs-pages";
    } else {
      result.type = "nextjs-app";
    }

    const candidateDirs = [...NEXTJS_SCAN_DIRS];
    for (const dir of candidateDirs) {
      const abs = path.join(projectRoot, dir);
      if (await fs.pathExists(abs)) {
        result.scanDirs.push(abs);
      }
      const srcNested = path.join(projectRoot, "src", dir);
      if (dir !== "src" && (await fs.pathExists(srcNested))) {
        result.scanDirs.push(srcNested);
      }
    }

    if (hasAppDir) {
      const appApiDir = path.join(projectRoot, "app", "api");
      if (await fs.pathExists(appApiDir)) result.apiRouteDirs.push(appApiDir);
      result.apiRouteDirs.push(path.join(projectRoot, "app"));
    }
    if (hasSrcApp) {
      const srcAppApiDir = path.join(projectRoot, "src", "app", "api");
      if (await fs.pathExists(srcAppApiDir))
        result.apiRouteDirs.push(srcAppApiDir);
      result.apiRouteDirs.push(path.join(projectRoot, "src", "app"));
    }
    if (hasPagesDir) {
      const pagesApiDir = path.join(projectRoot, "pages", "api");
      if (await fs.pathExists(pagesApiDir))
        result.apiRouteDirs.push(pagesApiDir);
    }
    if (hasSrcPages) {
      const srcPagesApiDir = path.join(projectRoot, "src", "pages", "api");
      if (await fs.pathExists(srcPagesApiDir))
        result.apiRouteDirs.push(srcPagesApiDir);
    }
  } else if (hasReact) {
    result.framework = hasVite ? "vite" : "react";
    result.type = hasVite ? "vite-react" : "react";

    for (const dir of REACT_SCAN_DIRS) {
      const abs = path.join(projectRoot, dir);
      if (await fs.pathExists(abs)) {
        result.scanDirs.push(abs);
      }
    }
  }

  if (result.scanDirs.length === 0) {
    const fallback = path.join(projectRoot, "src");
    if (await fs.pathExists(fallback)) {
      result.scanDirs.push(fallback);
    }
  }

  result.scanDirs = [...new Set(result.scanDirs)];
  result.apiRouteDirs = [...new Set(result.apiRouteDirs)];

  return result;
}

async function hasNextConfig(projectRoot) {
  const configs = [
    "next.config.js",
    "next.config.mjs",
    "next.config.ts",
  ];
  for (const cfg of configs) {
    if (await fs.pathExists(path.join(projectRoot, cfg))) return true;
  }
  return false;
}
