import gains from "@gains/eslint-config";

export default [
  { ignores: ["src/generated/**", "dist/**", "eslint-config/**"] },
  ...gains,
  {
    languageOptions: {
      parserOptions: { tsconfigRootDir: import.meta.dirname },
    },
  },
];
