// 由 build 自动生成 src/version.js，版本号来自本仓库根目录的 VERSION 文件。
// 通过 npm run version:sync 调用，已接入 npm run build 的 prebuild 阶段。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(__dirname, '..') // beichen-web/

let version = '0.1.0'
try {
  version = readFileSync(resolve(projectRoot, 'VERSION'), 'utf8').trim()
} catch {}

const outPath = resolve(projectRoot, 'src/version.js')
mkdirSync(dirname(outPath), { recursive: true })
const content = `// 此文件由 build 自动生成（scripts/gen-version.mjs），请勿手动修改。
// 版本号来源：本仓库根目录 VERSION 文件。
export const WEB_VERSION = ${JSON.stringify(version)}
`

writeFileSync(outPath, content)
console.log('[gen-version] WEB_VERSION =', version)
