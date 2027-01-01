import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const core = resolve(process.env.RETHINK_CORE || join(root, '../rethink'))
const cli = join(root, 'scripts/package-local.mjs')
const sha = 'e1ebe57ee8e66b4444800fa752e3192f5832b930'
const read = (dir, path) => readFileSync(join(dir, path), 'utf8')

function temporary(t) {
    const dir = mkdtempSync(join(tmpdir(), 'rethink-lg-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    return dir
}

function generate(commit, output) {
    return spawnSync(process.execPath, [cli, core, commit, output], { encoding: 'utf8' })
}

test('standalone app keeps HA options, services and data mapping with safe defaults', (t) => {
    const output = temporary(t)
    const result = generate('v0.1.6', output)
    assert.equal(result.status, 0, result.stderr)
    const bundle = join(output, 'rethink_lg')
    const manifest = read(bundle, 'config.yaml')
    const original = read(root, 'rethink/config.yaml')
    assert.match(manifest, /^slug: rethink_lg$/m)
    assert.match(manifest, /^name: Rethink LG \(local\)$/m)
    assert.match(manifest, /^panel_title: Rethink LG \(local\)$/m)
    assert.match(manifest, /^version: '0\.1\.6-lg\.0\.ge1ebe57ee8e6'$/m)
    assert.match(manifest, /^boot: manual$/m)
    assert.doesNotMatch(manifest, /^(image|host_network):/m)
    assert.deepEqual(
        manifest.match(/^ +\d+\/tcp: .*$/gm),
        ['443', '8883', '46030', '47878'].map((port) => `    ${port}/tcp: null`),
    )
    for (const [start, end] of [
        ['environment:', 'boot:'],
        ['hassio_api:', 'panel_title:'],
        ['options:', null],
    ]) {
        const section = (text) => text.slice(text.indexOf(start), end ? text.indexOf(end) : undefined)
        assert.equal(section(manifest), section(original))
    }
    assert.equal(read(bundle, 'translations/en.yaml'), read(root, 'rethink/translations/en.yaml'))
    assert.match(original, /^slug: rethink$/m)
    assert.match(original, /^image: ghcr.io\/anszom\/rethink$/m)
})

test('export includes server, assets, license and revision, excludes working state', (t) => {
    const output = temporary(t)
    const result = generate(sha, output)
    assert.equal(result.status, 0, result.stderr)
    const bundle = join(output, 'rethink_lg')
    for (const path of [
        'scripts/write-version.sh',
        'Dockerfile',
        'config.jsonc',
        'package-lock.json',
        'rethink-cloud.ts',
        'html/index.html',
        'COPYING',
    ]) {
        const source = execFileSync('git', ['show', `${sha}:${path}`], { cwd: core, encoding: 'utf8' })
        const expected =
            path === 'Dockerfile' ? source.replace(/^ARG GIT_REVISION$/m, `ARG GIT_REVISION=${sha}`) : source
        assert.equal(read(bundle, path), expected)
    }
    const files = readdirSync(bundle, { recursive: true })
    assert.deepEqual(
        files.filter((path) =>
            /(^|\/)(?:\.git|state|options\.json|config\.json|\.env|node_modules|tests|dist|.*\.(?:key|pem|crt))$/.test(
                path,
            ),
        ),
        [],
    )
    mkdirSync(join(bundle, 'dist/util'), { recursive: true })
    execFileSync('sh', ['scripts/write-version.sh'], { cwd: bundle, env: { ...process.env, GIT_REVISION: sha } })
    assert.match(read(bundle, 'dist/util/version.js'), /revision = 'e1ebe57'/)
})

test('refuse incompatible history, in-repo output and overwrites', (t) => {
    const output = temporary(t)
    assert.notEqual(generate('v0.1.6^', output).status, 0)
    assert.notEqual(generate('not-a-revision', output).status, 0)
    assert.deepEqual(readdirSync(output), [])
    assert.notEqual(generate(sha, root).status, 0)
    const destination = join(output, 'rethink_lg')
    mkdirSync(destination)
    assert.notEqual(generate(sha, output).status, 0)
    assert.ok(existsSync(destination))
    assert.deepEqual(readdirSync(destination), [])
})

test('export reviewed post-release sources and assets', (t) => {
    const current = '188822c373ba319789416618ec2be0c0adba0203'
    const output = temporary(t)
    const result = generate(current, output)
    assert.equal(result.status, 0, result.stderr)
    const bundle = join(output, 'rethink_lg')
    assert.match(read(bundle, 'config.yaml'), /^version: '0\.1\.6-lg\.[1-9]\d*\.g188822c373ba'$/m)
    for (const path of ['cloud/devices/2REF12EII_P_2.ts', 'html/index.html']) {
        const source = execFileSync('git', ['show', `${current}:${path}`], { cwd: core, encoding: 'utf8' })
        assert.equal(read(bundle, path), source)
    }
})

test('require an explicit commit and output directory', () => {
    const result = spawnSync(process.execPath, [cli], { encoding: 'utf8' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Usage: node/)
})
