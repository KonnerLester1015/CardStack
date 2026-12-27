import js from "@eslint/js"
import ts from "typescript-eslint"
export default ts.config(
  {
    ignores: [
      "**/dist/**",
      "**/.tools/**",
      "**/.tmp/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
)
