import { migrate, closeDb } from '../src/lab/db';
try {
  await migrate(process.argv[2] || 'up');
} finally {
  await closeDb();
}
