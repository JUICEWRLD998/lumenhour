/** Puts a fresh copy of the contract on Stellar testnet and writes its address to deployment.json. */
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Address, Operation } from "@stellar/stellar-sdk";
import { contractLink, newAccount, submit, txLink } from "../lib/chain.ts";

const wasm = readFileSync("contract/target/wasm32v1-none/release/lumenhour.wasm");
const hash = createHash("sha256").update(wasm).digest();
const deployer = await newAccount();
const upload = await submit(deployer, () => Operation.uploadContractWasm({ wasm }));
const create = await submit<string>(deployer, () => Operation.createCustomContract({
  address: new Address(deployer.publicKey()), wasmHash: hash, salt: randomBytes(32),
}));
writeFileSync("deployment.json", JSON.stringify({
  network: "testnet",
  contract: create.value,
  wasmHash: hash.toString("hex"),
  upload: upload.hash,
  create: create.hash,
}, null, 2) + "\n");
console.log(`${create.value}\n${wasm.length} bytes, ${hash.toString("hex")}\n${contractLink(create.value)}\n${txLink(create.hash)}`);
