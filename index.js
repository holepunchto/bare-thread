const Bundle = require('bare-bundle')
const traverse = require('bare-module-traverse')
const { startsWithWindowsDriveLetter } = require('bare-module-resolve')
const URL = require('bare-url')
const constants = require('./lib/constants')
const binding = require('./binding')

const PROTOCOL_KIND = Symbol.for('bare.module.protocol.kind')

const readModule = readerFor(module.protocol)
const listPrefix = listerFor(module.protocol)
const probeModule = proberFor(module.protocol)
const resolveModule = resolverFor(module.protocol)

module.exports = exports = class Thread {
  constructor(entry, opts = {}) {
    let source

    if (Buffer.isBuffer(entry)) {
      source = entry
    } else {
      source = Thread.prepare(entry, { shared: true })

      if (opts.mount === undefined) opts = { ...opts, mount: Thread.mountFor(entry) }
    }

    this._thread = new Bare.Thread('bare:/thread.bundle', source, opts)
  }

  get joined() {
    return this._thread.joined
  }

  join() {
    this._thread.join()
  }

  suspend(linger) {
    this._thread.suspend(linger)
  }

  wakeup(deadline) {
    this._thread.wakeup(deadline)
  }

  resume() {
    this._thread.resume()
  }

  terminate() {
    this._thread.terminate()
  }

  [Symbol.for('bare.inspect')]() {
    return {
      __proto__: { constructor: Thread },

      joined: this.joined
    }
  }

  static get cpu() {
    return binding.getCPU()
  }

  static get id() {
    return binding.getID()
  }

  static get name() {
    return binding.getName()
  }

  static set name(name) {
    if (typeof name !== 'string') name = name.toString()

    binding.setName(name)
  }

  static get priority() {
    return binding.getPriority()
  }

  static set priority(priority) {
    binding.setPriority(priority)
  }
}

exports.isMainThread = Bare.Thread.isMainThread

exports.self = Bare.Thread.self

exports.prepare = function prepare(entry, opts) {
  entry = entryURL(entry)

  const bundle = new Bundle()

  const dependencies = traverse(
    entry,
    { resolutions: module.resolutions, resolve: traverse.resolve.bare },
    readModule,
    listPrefix,
    probeModule,
    resolveModule
  )[Symbol.iterator]()

  let next = dependencies.next()

  while (next.done !== true) {
    const { url, source, type, imports } = next.value

    // Native addons are loaded from disk, so embedding them is dead weight.
    if (type !== traverse.constants.ADDON || isWebAssembly(url)) {
      bundle.write(url.href, source, {
        main: url.href === entry.href,
        imports
      })
    }

    next = dependencies.next()
  }

  bundle.addons = next.value.addons.map((url) => url.href)
  bundle.assets = next.value.assets.map((url) => url.href)

  return bundle.toBuffer(opts)
}

exports.mountFor = function mountFor(entry) {
  const { href, pathname, search, hash } = entryURL(entry)

  return href.slice(0, href.length - pathname.length - search.length - hash.length) + '/'
}

function entryURL(entry) {
  if (startsWithWindowsDriveLetter(entry)) entry = '/' + entry

  let base = URL.pathToFileURL('./')

  // If `bare-thread` itself was loaded from within a bundle, its module URL
  // contains a `.bundle` segment. When the entry resolves to a location inside
  // that same bundle, prepare it relative to the bundle so that its sources are
  // read back out of the bundle rather than from disk.
  const root = bundleURL(module.url)

  if (root !== null) {
    const resolved = new URL(entry, root)

    if (resolved.href.startsWith(root.href)) base = root
  }

  return new URL(entry, base)
}

function readerFor(protocol) {
  const version = protocol[PROTOCOL_KIND]

  if (version === 0) {
    return function readModule(url) {
      return protocol.existsSync(url) ? protocol.readSync(url) : null
    }
  }

  throw new Error(`Module protocol of version ${version} is not supported`)
}

function listerFor(protocol) {
  const version = protocol[PROTOCOL_KIND]

  if (version === 0) {
    return function listPrefix(url) {
      return protocol.listSync(url)
    }
  }

  throw new Error(`Module protocol of version ${version} is not supported`)
}

function proberFor(protocol) {
  const version = protocol[PROTOCOL_KIND]

  if (version === 0) {
    return function probeModule(url) {
      return protocol.existsSync(url)
    }
  }

  throw new Error(`Module protocol of version ${version} is not supported`)
}

// As the module loader does, so that a module reached through a symlink is
// read from where it really is and finds its dependencies from there.
function resolverFor(protocol) {
  const version = protocol[PROTOCOL_KIND]

  if (version === 0) {
    return function resolveModule(url) {
      return protocol.resolveSync(url)
    }
  }

  throw new Error(`Module protocol of version ${version} is not supported`)
}

function bundleURL(url) {
  const segments = url.pathname.split('/')

  let i = -1

  for (let j = 0; j < segments.length; j++) {
    if (segments[j].endsWith('.bundle')) i = j
  }

  if (i === -1) return null

  return new URL(segments.slice(0, i + 1).join('/') + '/', url)
}

function isWebAssembly(url) {
  return url.pathname.endsWith('.wasm')
}

exports.constants = constants
