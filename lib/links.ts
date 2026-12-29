import deployment from "../deployment.json" with { type: "json" };

export const CONTRACT = deployment.contract;
export const UNITS = 10_000_000n;

export const txLink = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const contractLink = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;
