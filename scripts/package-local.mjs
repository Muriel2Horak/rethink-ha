import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../', import.meta.url))
const template = 'a6e0f9a3d4ec25d74164ebc9aac61c4fa96f93a6'
const baseline = 'e1ebe57ee8e66b4444800fa752e3192f5832b930' // core v0.1.6
const buildFiles = [
    '.dockerignore',
    'COPYING',
    'Dockerfile',
    'config.jsonc',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'tsconfig.build.json',
    'scripts/write-version.sh',
]

function git(cwd, ...args) {
    return execFileSync('git', args, { cwd, maxBuffer: 32 * 1024 * 1024 })
}

function exportTree(repo, revision, files, destination) {
    const input = git(repo, 'archive', '--format=tar', revision, '--', ...files)
    execFileSync('tar', ['-xf', '-', '-C', destination], { input })
}

function coreFiles(repo, sha) {
    // Pin the standalone config, build recipe and dependency inputs. Only the runtime sources may vary.
    git(repo, 'merge-base', '--is-ancestor', baseline, sha)
    git(repo, 'diff', '--quiet', baseline, sha, '--', ...buildFiles)
    const files = [...buildFiles]
    const trees = ['bridge', 'cloud', 'management', 'types', 'util', 'html', 'rethink-cloud.ts']
    const entries = git(repo, 'ls-tree', '-r', '-z', sha, '--', ...trees)
        .toString()
        .split('\0')
    for (const entry of entries) {
        const [mode, path] = entry.split('\t')
        if (!path) continue
        const runtime = /^(bridge|cloud|management|types|util)\/[\w./-]+\.ts$/
        const asset = /^html\/[\w.-]+\.(js|html|svg|png)$/
        if (path !== 'rethink-cloud.ts' && !runtime.test(path) && !asset.test(path)) continue
        if (!/^100(644|755) blob /.test(mode)) throw new Error('Unsupported source type')
        files.push(path)
    }
    for (const required of ['rethink-cloud.ts', 'util/hassio.ts', 'html/index.html']) {
        if (!files.includes(required)) throw new Error(`Missing required app source ${required}`)
    }
    return files
}

function prepare(repo, revision, output) {
    const sha = git(repo, 'rev-parse', '--verify', '--end-of-options', `${revision}^{commit}`).toString().trim()
    const parent = realpathSync(output)
    if (spawnSync('git', ['rev-parse', '--git-dir'], { cwd: parent }).status === 0) {
        throw new Error('Choose an output directory outside any repository')
    }
    const destination = join(parent, 'rethink_lg')
    if (existsSync(destination)) throw new Error('Choose a new output directory to avoid overwriting rethink_lg')
    const files = coreFiles(repo, sha)
    const count = git(repo, 'rev-list', '--count', `${baseline}..${sha}`).toString().trim()
    const staging = mkdtempSync(join(parent, '.rethink-lg-'))
    try {
        exportTree(repo, sha, files, staging)
        exportTree(app, `${template}:rethink`, ['config.yaml', 'icon.png', 'logo.png', 'translations'], staging)
        const manifest = join(staging, 'config.yaml')
        const config = readFileSync(manifest, 'utf8')
            .replace(/^(name|panel_title): Rethink$/gm, '$1: Rethink LG (local)')
            .replace(/^slug: rethink$/m, 'slug: rethink_lg')
            .replace(/^version: '0\.1\.6'$/m, `version: '0.1.6-lg.${count}.g${sha.slice(0, 12)}'`)
            .replace(/^image: .*\n/m, '')
            .replace(/^boot: auto$/m, 'boot: manual')
            .replace(/^# Device-facing ports\.[\s\S]*?^ports:$/m, 'ports:')
            .replace(/^( +\d+\/tcp:) \d+$/gm, '$1 null')
        writeFileSync(manifest, config)
        const dockerfile = join(staging, 'Dockerfile')
        const recipe = readFileSync(dockerfile, 'utf8').replace(/^ARG GIT_REVISION$/m, `ARG GIT_REVISION=${sha}`)
        writeFileSync(dockerfile, recipe)
        writeFileSync(join(staging, 'DOCS.md'), readFileSync(join(app, 'LOCAL.md')))
        renameSync(staging, destination)
        console.log(`Prepared rethink_lg from ${sha}`)
    } finally {
        rmSync(staging, { recursive: true, force: true })
    }
}

if (process.argv.length !== 5) throw new Error('Usage: node scripts/package-local.mjs CORE COMMIT OUTPUT_DIRECTORY')
prepare(...process.argv.slice(2))
