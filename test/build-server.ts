// Builds the app for api.test.ts, the same way as `pnpm build`, but into its own folder:
// .nuxt and .output may be in use by a running `pnpm dev` or `pnpm preview`.
import { buildNuxt, loadNuxt } from 'nuxt/kit'

const [buildDir, outputDir] = process.argv.slice(2)
if (!buildDir || !outputDir) throw new Error('Usage: node test/build-server.ts <build folder> <output folder>')

const nuxt = await loadNuxt({ dev: false, overrides: { buildDir, nitro: { output: { dir: outputDir } } } })
await buildNuxt(nuxt)
await nuxt.close()
