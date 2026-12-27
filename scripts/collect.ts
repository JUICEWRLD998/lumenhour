/** Saves the signed hours of the given houses in data/: npm run collect <house> ... */
import { collect } from "../lib/archive.ts";

for (const id of process.argv.slice(2).map(Number)) {
  const a = await collect(id);
  console.log(`House ${id}: ${a.hours.length} hours kept`);
}
