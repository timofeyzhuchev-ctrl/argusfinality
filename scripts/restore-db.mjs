import { PGlite } from '@electric-sql/pglite';
import { readFileSync, existsSync, renameSync, lstatSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
const id = process.argv[2];
if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Use a backup UUID');
if (process.argv[3] !== 'after-snapshot') throw Error('Use restore-db.ps1');
const root = resolve('.runtime');
const path = resolve(root, 'pg'),
  staging = resolve(root, 'recover-' + randomUUID());
if (lstatSync(root).isSymbolicLink() || lstatSync(path).isSymbolicLink())
  throw Error('Unexpected link');
const old = resolve(root, 'previous-' + randomUUID());
const db = new PGlite(staging, {
  loadDataDir: new Blob([readFileSync(root + '/snapshots/' + id + '.tgz')]),
});
try {
  await db.query('SELECT count(*) FROM argus_lab.profiles');
  await db.query('SELECT count(*) FROM argus_lab.photos');
} finally {
  await db.close();
}
renameSync(path, old);
try {
  renameSync(staging, path);
} catch (e) {
  renameSync(old, path);
  throw e;
}
console.log('Previous database retained at', old);
