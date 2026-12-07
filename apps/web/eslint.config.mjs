import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: [
      ".next-e2e/**",
      "scripts/intro-render/.out/**",
      ".next-noenv/**",
      ".next/**",
      "node_modules/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
    ],
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },
  {
    // Playwright fixtures receive a `use` callback that is not React's `use` hook.
    files: ["tests/e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // The structured logger is the only module allowed to write to the console directly.
    files: ["src/lib/logging/**"],
    rules: { "no-console": "off" },
  },
  {
    // Firebase SDK access is restricted to the data layer — never inside visual components.
    files: ["src/components/**", "src/app/**/page.tsx", "src/app/**/layout.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["firebase/*", "firebase-admin", "firebase-admin/*"],
              message: "Use a feature repository in src/features/*/api instead.",
            },
          ],
        },
      ],
    },
  },
];

export default config;
