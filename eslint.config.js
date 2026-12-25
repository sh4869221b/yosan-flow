import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import svelte from "eslint-plugin-svelte";
import ts from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    ".svelte-kit/",
    "build/",
    "node_modules/",
    ".wrangler/",
    "**/.cloudflare/",
    ".tmp-pr-worker.js",
    ".tmp-*/",
    "coverage/",
    "test-results/",
    "playwright-report/",
  ]),
  ts.configs.recommended,
  svelte.configs.recommended,
  svelte.configs.prettier,
  {
    files: ["src/**/*.ts", "src/**/*.svelte", "tests/unit/**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        extraFileExtensions: [".svelte"],
      },
    },
    rules: { "@typescript-eslint/no-deprecated": "error" },
  },
  {
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
    },
    rules: {
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["**/*.ts", "**/*.svelte.ts"],
    rules: {
      // TypeScript-aware analysis replaces the core rule for TS declarations.
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["src/**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx,svelte}"],
    ignores: ["src/lib/components/ui/**"],
    rules: {
      // Acquired UI owns Bits UI primitives; feature code uses those adapters.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^bits-ui(?:/|$)",
              caseSensitive: true,
              message:
                "Use the shared components in #lib/components/ui instead.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            ":matches(ImportExpression, TSImportType)[source.value=/^bits-ui($|\\x2f)/]",
          message: "Bits UI imports belong only in src/lib/components/ui/**.",
        },
        {
          selector:
            "ImportExpression > TemplateLiteral.source[expressions.length=0] > TemplateElement[value.cooked=/^bits-ui($|\\x2f)/]",
          message: "Bits UI imports belong only in src/lib/components/ui/**.",
        },
        {
          selector:
            "CallExpression[callee.name='require'] > Literal.arguments[value=/^bits-ui($|\\x2f)/]",
          message: "Bits UI imports belong only in src/lib/components/ui/**.",
        },
        {
          selector:
            "CallExpression[callee.name='require'] > TemplateLiteral.arguments[expressions.length=0] > TemplateElement[value.cooked=/^bits-ui($|\\x2f)/]",
          message: "Bits UI imports belong only in src/lib/components/ui/**.",
        },
        {
          selector:
            ":matches(ImportExpression > TemplateLiteral.source, CallExpression[callee.name='require'] > TemplateLiteral.arguments)[expressions.length>0] > TemplateElement:first-child[value.cooked=/^bits-ui\\x2f/]",
          message: "Bits UI imports belong only in src/lib/components/ui/**.",
        },
      ],
    },
  },
  {
    files: [
      "eslint.config.js",
      "vite.config.ts",
      "vitest.config.ts",
      "playwright.config.ts",
      "scripts/e2e-*.ts",
      "scripts/fallow-ci.ts",
      "scripts/ci-changes.ts",
      "scripts/pr-preview*.ts",
      "tests/**/*.ts",
    ],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: [
      "src/lib/server/**/*.ts",
      "src/routes/**/+page.server.ts",
      "src/routes/**/+server.ts",
    ],
    languageOptions: {
      globals: {
        ...globals.serviceworker,
      },
    },
  },
  {
    files: ["src/**/*.svelte", "src/**/*.svelte.ts", "src/**/*.svelte.js"],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
    rules: {
      "svelte/require-each-key": "error",
      "svelte/button-has-type": "error",
      // Already enforced by the recommended preset; retain error severity rather than
      // weakening existing checks to the warning level proposed in #234.
      "svelte/no-unused-props": "error",
      // The Svelte-aware replacement preserves $props/$derived declarations.
      // Ordinary TypeScript files retain the core prefer-const rule.
      "prefer-const": "off",
      "svelte/prefer-const": "error",
      // UI mutations need reactive collections. Nonreactive bookkeeping must
      // explain a narrowly scoped exception at the individual declaration.
      "svelte/prefer-svelte-reactivity": "error",
    },
    languageOptions: {
      parserOptions: {
        parser: ts.parser,
        projectService: true,
        extraFileExtensions: [".svelte"],
      },
    },
  },
);
