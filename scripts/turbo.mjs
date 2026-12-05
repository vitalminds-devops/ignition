import { createRequire } from 'node:module';

// Standalone output can contain native dependencies and absolute platform paths.
process.env.IGNITION_CACHE_PLATFORM = `${process.platform}-${process.arch}-${process.versions.node}`;
process.argv.splice(1, 1, 'turbo', 'run');
createRequire(import.meta.url)('../node_modules/turbo/bin/turbo');
