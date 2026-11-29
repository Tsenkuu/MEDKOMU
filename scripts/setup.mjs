import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const destination = new URL('../.env', import.meta.url);
let template = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const password = randomBytes(18).toString('base64url');
template = template
  .replace('JWT_SECRET=GENERATE_RANDOM_64_HEX', `JWT_SECRET=${randomBytes(32).toString('hex')}`)
  .replace(
    'ENCRYPTION_KEY=GENERATE_RANDOM_64_HEX',
    `ENCRYPTION_KEY=${randomBytes(32).toString('hex')}`,
  )
  .replace('ADMIN_PASSWORD=SET_A_STRONG_PASSWORD', `ADMIN_PASSWORD=${password}`)
  .replaceAll('=CHANGE_ME', `=${randomBytes(24).toString('hex')}`);
await writeFile(destination, template, { flag: 'wx', mode: 0o600 });
console.log('.env dibuat. Baca ADMIN_PASSWORD di .env untuk login; jangan commit berkas tersebut.');
