/**
 * Plants one bug at a time in a copy of the contract and runs its tests: node scripts/planted.mjs
 * A bug is caught when the tests fail. A copy that does not compile does not count as caught.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const BUGS = [
  ["one phone can decide", "const QUORUM: u32 = 2;", "const QUORUM: u32 = 1;"],
  ["a tie changes the state", "on + off >= QUORUM && on != off", "on + off >= QUORUM"],
  ["lit and dark are swapped", "h.lit = on > off;", "h.lit = on < off;"],
  ["the signature is not checked", "    env.crypto().secp256r1_verify(&room.phone, &digest, &r.sig);\n", "    let _ = (&room.phone, &digest);\n"],
  ["the signed message leaves out the room", "    b.extend_from_array(&room.to_be_bytes());\n", "    let _ = room;\n"],
  ["the signed message leaves out the hour", "    b.extend_from_array(&hour.to_be_bytes());\n", "    let _ = hour;\n"],
  ["the signed message leaves out the house", "    b.extend_from_array(&house.to_be_bytes());\n", "    let _ = house;\n"],
  ["a second report replaces the first", "        return false;\n", ""],
  ["power is accepted in minutes the phone slept", "r.seen & !FULL != 0 || r.lit & !r.seen != 0", "r.seen & !FULL != 0"],
  ["an hour closes before it is over", "        if now < end {", "        if now + 3600 < end {"],
  ["late phones are not waited for", "heard < expected && now < end + h.wait as u64", "heard < expected && now < end"],
  ["payers do not have to sign", "            payer.require_auth();\n            if sum", "            if sum"],
  ["the seller does not have to sign", "        seller.require_auth();\n", ""],
  ["one phone may sit in two rooms", "if phones.contains_key(r.phone.clone())", "if false && phones.contains_key(r.phone.clone())"],
  ["the seller may pay for a room", "if r.payer == seller {", "if false && r.payer == seller {"],
  ["a room can go below zero", "let share = due.min(room.left);", "let share = due;"],
  ["the hour after the last one can close", "        if n >= h.hours {", "        if n > h.hours {"],
  ["leftover money stays in the contract", "let ended = h.next >= h.hours;", "let ended = h.next > h.hours;"],
  ["a room that left keeps paying", "    hour < room.until && ", "    "],
  ["a blocked seller loses what is owed", "if h.owed > 0 && matches!(bank.try_transfer(&me, &h.seller, &h.owed), Ok(Ok(()))) {", "if h.owed > 0 {\n        let _ = bank.try_transfer(&me, &h.seller, &h.owed);"],
  ["a taken house number is opened again", "if env.storage().persistent().has(&Key::House(house)) {", "if false {"],
];

const work = "contract/target/planted";
mkdirSync(`${work}/src`, { recursive: true });
for (const f of ["Cargo.toml", "Cargo.lock", "src/test.rs"]) cpSync(`contract/${f}`, `${work}/${f}`);
const source = readFileSync("contract/src/lib.rs", "utf8").replaceAll("\r\n", "\n");
const test = () => {
  const r = spawnSync("cargo", ["test"], {
    cwd: work, encoding: "utf8", env: { ...process.env, CARGO_TARGET_DIR: `${process.cwd()}/contract/target/planted-build` },
  });
  const out = r.stdout + r.stderr;
  return /test result: ok/.test(out) ? "pass" : /test result: FAILED/.test(out) ? "fail" : "broken";
};

for (const [name, from] of BUGS) if (source.split(from).length !== 2) throw new Error(`"${name}" must match exactly one place`);
writeFileSync(`${work}/src/lib.rs`, source);
if (test() !== "pass") throw new Error("The tests must pass before a bug is planted.");
let caught = 0;
for (const [name, from, to] of BUGS) {
  writeFileSync(`${work}/src/lib.rs`, source.replace(from, () => to));
  const result = test();
  if (result === "fail") caught++;
  console.log(`${{ fail: "caught", pass: "MISSED", broken: "does not compile" }[result]}  ${name}`);
}
console.log(`\n${caught} of ${BUGS.length} planted bugs caught`);
process.exitCode = caught === BUGS.length ? 0 : 1;
