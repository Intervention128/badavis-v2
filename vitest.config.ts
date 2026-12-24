import { defineConfig } from 'vitest/config'

// Load .env for local runs; CI copies .env.development.example.
try {
  process.loadEnvFile()
}
catch {
  // no .env file
}

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['test/global-setup.ts'],
  },
})
