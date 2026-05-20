import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/.next/**",
      "**/coverage/**",
      "**/dist/**",
      "**/*.tsbuildinfo",
      "apps/editor/next-env.d.ts",
      "**/drizzle.config.ts",
      "packages/db/scripts/*.mjs",
      "scripts/*.mjs",
      "eslint.config.js",
      "node_modules/**",
      "aidp-monitor/**",
      ".aidp/adapters/**"
    ]
  },
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error"
    }
  },
  {
    files: ["apps/editor/**/*.tsx"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off"
    }
  }
);
