import { rmSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
rmSync(resolve(root, "dist"), { recursive: true, force: true });

async function buildBundle(entrypoint: string, outfile: string, target: "bun" | "node") {
  const result = await Bun.build({
    entrypoints: [resolve(root, entrypoint)],
    outdir: resolve(root, outfile, ".."),
    naming: outfile.split("/").at(-1),
    target,
    format: "esm",
    minify: false,
    sourcemap: "none",
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error(`Build failed for ${entrypoint}`);
  }
}

await Promise.all([
  buildBundle("src/plugin.ts", "dist/plugin.js", "bun"),
  buildBundle("src/cli.ts", "dist/cli.js", "bun"),
  buildBundle("src/adapters/agy.ts", "dist/adapters/agy.mjs", "node"),
  buildBundle("src/adapters/pi.ts", "dist/adapters/pi.mjs", "node"),
  buildBundle("src/adapters/claude.ts", "dist/adapters/claude.mjs", "node"),
  buildBundle("src/adapters/opencode.ts", "dist/adapters/opencode.mjs", "node"),
]);

const vite = Bun.spawn(["bunx", "vite", "build", "--config", "web/vite.config.ts"], {
  cwd: root,
  stdout: "inherit",
  stderr: "inherit",
});
const exitCode = await vite.exited;
if (exitCode !== 0) {
  throw new Error(`Vite build exited with code ${exitCode}`);
}

console.log("Built dist/plugin.js, dist/cli.js, dist/adapters/*.mjs, and dist/ui/");
