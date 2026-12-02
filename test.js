const test = require('brittle')
const fs = require('bare-fs')
const path = require('bare-path')
const lex = require('bare-module-lexer')
const Bundle = require('bare-bundle')
const { pathToFileURL } = require('bare-url')
const Thread = require('.')

test('basic', (t) => {
  const thread = new Thread(require.resolve('./test/fixtures/basic/index.js'))
  thread.join()
  t.pass()
})

test('joined', (t) => {
  t.plan(2)

  const thread = new Thread(require.resolve('./test/fixtures/basic/index.js'))
  t.is(thread.joined, false)
  thread.join()
  t.is(thread.joined, true)
})

test('nested', (t) => {
  const thread = new Thread(require.resolve('./test/fixtures/nested/a.js'))
  thread.join()
  t.pass()
})

test('from buffer', (t) => {
  const bundle = new Bundle().write('/index.js', "console.log('Hello world')", { main: true })
  const thread = new Thread(bundle.toBuffer())
  thread.join()
  t.pass()
})

test('from buffer with absolute keys', (t) => {
  const data = new SharedArrayBuffer(4)

  const root = pathToFileURL(path.resolve('/thread') + path.sep)

  const bundle = new Bundle()
    .write(new URL('index.js', root).href, "require('./lib/dep')", { main: true })
    .write(new URL('lib/dep.js', root).href, 'new Int32Array(Bare.Thread.self.data)[0] = 1')

  const thread = new Thread(bundle.toBuffer(), { data, mount: root })
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('Thread.mountFor()', (t) => {
  t.is(Thread.mountFor(require.resolve('./test/fixtures/basic/index.js')), 'file:///')
  t.is(Thread.mountFor(new URL('file:///c:/app/index.js')), 'file:///')
  t.is(Thread.mountFor(new URL('file://host/share/index.js')), 'file://host/')
  t.is(Thread.mountFor(new URL('bare:/app.bundle/index.js')), 'bare:/')
  t.is(Thread.mountFor(new URL('pear://user@key:1/index.js?query#hash')), 'pear://user@key:1/')
})

test('Thread.cpu', (t) => {
  t.comment(Thread.cpu)
})

test('name property', (t) => {
  Thread.name = 'bare-test'

  t.is(Thread.name, 'bare-test')
})

test('priority', (t) => {
  const defaultPriority = Thread.priority

  Thread.priority = Thread.constants.priority.PRIORITY_BELOW_NORMAL

  t.ok(Thread.priority !== defaultPriority)
})

test('Thread.id', (t) => {
  t.comment(Thread.id)
})

test('deferred require of a module loaded in this thread', (t) => {
  // Loading the module here records the specifiers it resolves on the way in,
  // but not the one behind its deferred `require()`. The thread must still be
  // given a bundle that holds it.
  t.is(require('./test/fixtures/deferred/lib').eager, 'eager')

  const data = new SharedArrayBuffer(4)
  const thread = new Thread(require.resolve('./test/fixtures/deferred/index.js'), { data })
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('Thread.prepare() lists addons', (t) => {
  const bundle = Bundle.from(Thread.prepare(require.resolve('./test/fixtures/nested/a.js')))

  t.ok(bundle.addons.includes(pathToFileURL(require.addon.resolve('.')).href))
})

test('Thread.prepare() lists no addons for a graph without any', (t) => {
  const bundle = Bundle.from(Thread.prepare(require.resolve('./test/fixtures/basic/index.js')))

  t.alike(bundle.addons, [])
})

test('Thread.prepare() lists assets', (t) => {
  const bundle = Bundle.from(Thread.prepare(require.resolve('./test/fixtures/asset/index.js')))

  t.alike(bundle.assets, [pathToFileURL(require.asset('./test/fixtures/asset/asset.md')).href])
})

test('asset import', (t) => {
  const data = new SharedArrayBuffer(4)
  const thread = new Thread(require.resolve('./test/fixtures/asset/index.js'), { data })
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('asset import of a module loaded in this thread', (t) => {
  t.ok(require('./test/fixtures/asset/lib')().endsWith('asset.md'))

  const data = new SharedArrayBuffer(4)
  const thread = new Thread(require.resolve('./test/fixtures/asset/index.js'), { data })
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('Thread.prepare() lists the assets of an asset directory', (t) => {
  const bundle = Bundle.from(
    Thread.prepare(require.resolve('./test/fixtures/asset-directory/index.js'))
  )

  t.alike(bundle.assets, [
    pathToFileURL(require.asset('./test/fixtures/asset-directory/dir/a.md')).href,
    pathToFileURL(require.asset('./test/fixtures/asset-directory/dir/nested/b.md')).href
  ])
})

test('asset directory import', (t) => {
  const data = new SharedArrayBuffer(4)
  const thread = new Thread(require.resolve('./test/fixtures/asset-directory/index.js'), { data })
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('asset directory import of a module loaded in this thread', (t) => {
  t.ok(require('./test/fixtures/asset-directory/lib')().endsWith('dir'))

  const data = new SharedArrayBuffer(4)
  const thread = new Thread(require.resolve('./test/fixtures/asset-directory/index.js'), { data })
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('imports attribute', (t) => {
  const data = new SharedArrayBuffer(4)
  const thread = new Thread(
    require.resolve('./test/fixtures/imports/index.js', {
      with: { imports: './test/fixtures/imports/imports.json' }
    }),
    { data }
  )
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('imports attribute with base URL', (t) => {
  const data = new SharedArrayBuffer(4)
  const thread = new Thread(
    require.resolve('./test/fixtures/imports/base.js', __filename, {
      with: { imports: './test/fixtures/imports/imports.json' }
    }),
    { data }
  )
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('imports attribute with computed specifier', (t) => {
  const specifier = './test/fixtures/imports/' + 'computed.js'

  const data = new SharedArrayBuffer(4)
  const thread = new Thread(
    require.resolve(specifier, { with: { imports: './test/fixtures/imports/imports.json' } }),
    { data }
  )
  thread.join()

  t.is(new Int32Array(data)[0], 1)
})

test('Thread.prepare() applies the imports attribute', (t) => {
  const entry = require.resolve('./test/fixtures/imports/index.js', {
    with: { imports: './test/fixtures/imports/imports.json' }
  })

  const bundle = Bundle.from(Thread.prepare(entry))

  t.is(
    bundle.resolutions[pathToFileURL(entry).href].dep,
    pathToFileURL(require.resolve('./test/fixtures/imports/dep.js')).href
  )
})

test('bundled thread', async (t) => {
  const run = await loadBundle(t, {
    '/worker.js': "new Int32Array(Bare.Thread.self.data)[0] = require('./dep')",
    '/dep.js': 'module.exports = 1'
  })

  t.is(run('./worker.js'), 1)
})

test('bundled thread, import redirected within the bundle', async (t) => {
  const run = await loadBundle(
    t,
    {
      '/worker.js': "new Int32Array(Bare.Thread.self.data)[0] = require('./dep')",
      '/dep.js': 'module.exports = 1',
      '/redirect.js': 'module.exports = 2'
    },
    {
      '/worker.js': { './dep': '/redirect.js' }
    }
  )

  t.is(run('./worker.js'), 2)
})

test('bundled thread, import redirected out of the bundle', async (t) => {
  const run = await loadBundle(
    t,
    {
      '/worker.js': "new Int32Array(Bare.Thread.self.data)[0] = require('./dep')"
    },
    {
      '/worker.js': {
        './dep': pathToFileURL(require.resolve('./test/fixtures/redirect')).href
      }
    }
  )

  t.is(run('./worker.js'), 2)
})

test('bundled thread, import redirected in a dependency', async (t) => {
  const run = await loadBundle(
    t,
    {
      '/worker.js': "new Int32Array(Bare.Thread.self.data)[0] = require('./lib')",
      '/lib.js': "module.exports = require('./dep')",
      '/dep.js': 'module.exports = 1',
      '/redirect.js': 'module.exports = 2'
    },
    {
      '/lib.js': { './dep': '/redirect.js' }
    }
  )

  t.is(run('./worker.js'), 2)
})

test('bundled thread, imports attribute', async (t) => {
  const run = await loadBundle(t, {
    '/worker.js': "new Int32Array(Bare.Thread.self.data)[0] = require('dep')",
    '/dep.js': 'module.exports = 1',
    '/imports.json': '{ "dep": "./dep.js" }'
  })

  t.is(run('./worker.js', { with: { imports: './imports.json' } }), 1)
})

// Writes a bundle holding the given files and a copy of `bare-thread`, and
// loads it from disk. The returned function runs one of the files in a thread
// spawned from within the bundle, resolving it with the given options, and
// returns the value it stored in the thread data.
async function loadBundle(t, files, resolutions = {}) {
  const dir = await t.tmp()

  const source = fs.readFileSync(require.resolve('.'))

  const bundle = new Bundle()
    .write(
      '/index.js',
      `
      const Thread = require('bare-thread')

      module.exports = function run(entry, data, opts) {
        new Thread(require.resolve(entry, opts), { data }).join()
      }
      `,
      { main: true }
    )
    .write('/node_modules/bare-thread/index.js', source)

  for (const [key, source] of Object.entries(files)) bundle.write(key, source)

  // The dependencies of `bare-thread` live outside the bundle and so must be
  // redirected to their location on disk.
  const imports = {}

  for (const { specifier } of lex(source).imports) {
    imports[specifier] = pathToFileURL(require.resolve(specifier)).href
  }

  bundle.resolutions = {
    '/index.js': { 'bare-thread': '/node_modules/bare-thread/index.js' },
    '/node_modules/bare-thread/index.js': imports,
    ...resolutions
  }

  const file = path.join(dir, 'app.bundle')

  fs.writeFileSync(file, bundle.toBuffer())

  const run = require(file)

  return function (entry, opts) {
    const data = new SharedArrayBuffer(4)
    t.execution(() => run(entry, data, opts))
    return new Int32Array(data)[0]
  }
}

test('Thread.prepare() reads a dependency reached through a symlink from where it is', async (t) => {
  const root = await t.tmp()

  const app = path.join(root, 'app')
  const modules = path.join(root, 'store', 'node_modules')

  const files = {
    [path.join(app, 'index.js')]: "require('dep')\n",
    [path.join(modules, 'dep', 'package.json')]: '{ "name": "dep" }',
    [path.join(modules, 'dep', 'index.js')]: "module.exports = require('inner')\n",
    [path.join(modules, 'inner', 'package.json')]: '{ "name": "inner" }',
    [path.join(modules, 'inner', 'index.js')]: 'module.exports = 1\n'
  }

  for (const file in files) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, files[file])
  }

  // As a package manager links a dependency whose own dependencies are next to
  // it rather than inside of it.
  fs.mkdirSync(path.join(app, 'node_modules'))
  fs.symlinkSync(path.join(modules, 'dep'), path.join(app, 'node_modules', 'dep'), 'junction')

  const bundle = Bundle.from(Thread.prepare(path.join(app, 'index.js')))

  const inner = pathToFileURL(fs.realpathSync(path.join(modules, 'inner', 'index.js'))).href

  t.ok(bundle.exists(inner))
})
