import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // next/link asks the server for every page a visible link points to. Ours waits for the tap.
    files: ["src/**"],
    ignores: ["src/components/link.tsx"],
    rules: { "no-restricted-imports": ["error", { name: "next/link", message: "Use @/components/link instead." }] },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", ".data/**"]),
]);
