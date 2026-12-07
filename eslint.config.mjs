import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Listing photos come from GridFS and Unsplash at many sizes; plain <img> with lazy loading is intentional.
      "@next/next/no-img-element": "off",
    },
  },
  {
    // Test scripts destructure shared fixtures, not all of which each one uses.
    files: ["tests/**"],
    rules: { "@typescript-eslint/no-unused-vars": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".mongo-data/**",
  ]),
]);

export default eslintConfig;
