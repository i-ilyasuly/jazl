import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
// Тесттердің тұрақты каталогы — tests/fixtures/catalog.json (seedCatalog осыны алады). Клиент көретін 40 үлгі (seed/demo.json) бөлек тексеріледі: tests/demo.test.ts
export default defineConfig({ test: { fileParallelism: false, testTimeout: 20000, env: { SEED_CATALOG: fileURLToPath(new URL("./tests/fixtures/catalog.json", import.meta.url)) } } });
