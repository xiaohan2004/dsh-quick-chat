import { createRequire } from 'node:module'
import { dirname, isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Resolve against the DSH host so desktop uses the modules bundled in app.asar.
export async function hostModule(name) {
  const anchors = [
    process.resourcesPath && join(process.resourcesPath, 'app.asar/dsh/index.js'),
    join(dirname(process.execPath), 'resources/app.asar/dsh/index.js'),
    process.argv[1],
    import.meta.filename,
  ]
  for (const anchor of anchors) {
    if (!anchor || !isAbsolute(anchor)) continue
    let resolved
    try {
      resolved = createRequire(anchor).resolve(name)
    } catch (error) {
      if (error.code === 'MODULE_NOT_FOUND') continue
      throw error
    }
    return import(pathToFileURL(resolved).href)
  }
  throw new Error(`Unable to resolve DSH runtime module ${name}`)
}
