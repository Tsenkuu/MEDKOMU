import { bootstrapAdmin } from './auth.js';
import { pool } from './db.js';
await bootstrapAdmin();
await pool.end();
console.log('Akun admin tersedia. Bootstrap tidak mengubah akun yang telah ada.');
