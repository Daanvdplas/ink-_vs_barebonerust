import { ethers } from "ethers";
import { readFileSync, writeFileSync } from "fs";
import path from "path";

const RPC_URL = "https://testnet-passet-hub-eth-rpc.polkadot.io";
const PASEO_CHAIN_ID = 420420422n;
const PRIVATE_KEY = process.env.PRIVATE_KEY || "";

const BYTECODE_PATH = path.join(
  __dirname,
  "mixocracy/mixocracy-contract-ink/target/ink/mixocracy_contract_ink.polkavm"
);

const OUTPUT_PATH = path.join(
  __dirname,
  "mixocracy/mixocracy-contract-ink/deployment_paseo.json"
);

async function main() {
  if (!PRIVATE_KEY) {
    throw new Error("PRIVATE_KEY env var is required for deployment");
  }

  console.log("📝 Deploying mixocracy ink! contract to Paseo (Passet Hub)");
  console.log(`RPC: ${RPC_URL}`);

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const wallet = new ethers.Wallet(PRIVATE_KEY, provider);

  const network = await provider.getNetwork();
  console.log(`Network chainId: ${network.chainId.toString()}`);
  if (network.chainId !== PASEO_CHAIN_ID) {
    throw new Error(
      `Wrong network. Expected ${PASEO_CHAIN_ID}, got ${network.chainId}`
    );
  }

  const balance = await provider.getBalance(wallet.address);
  console.log(`Deployer: ${wallet.address}`);
  console.log(`Balance: ${ethers.formatEther(balance)} PAS`);
  if (balance === 0n) {
    throw new Error("Account has zero PAS; fund it from the faucet before deploying.");
  }

  const bytecode = "0x" + readFileSync(BYTECODE_PATH).toString("hex");
  console.log(`Bytecode size: ${bytecode.length / 2} bytes`);

  const fee = await provider.getFeeData();
  const priorityFee = fee.maxPriorityFeePerGas ?? 1_000_000n;
  const maxFeePerGas = (fee.maxFeePerGas ?? fee.gasPrice ?? 1_000_000_000n) + priorityFee;

  console.log(
    `Fees → maxFeePerGas: ${maxFeePerGas.toString()}, maxPriorityFeePerGas: ${priorityFee.toString()}`
  );

  console.log("Sending deployment transaction...");
  const tx = await wallet.sendTransaction({
    data: bytecode,
    maxFeePerGas,
    maxPriorityFeePerGas: priorityFee,
  });

  console.log(`Tx hash: ${tx.hash}`);
  const receipt = await tx.wait();
  console.log("✅ Deployed!");
  console.log(`Contract address: ${receipt?.contractAddress}`);
  console.log(`Gas used: ${receipt?.gasUsed?.toString()}`);

  const deploymentInfo = {
    address: receipt?.contractAddress,
    deploymentTx: tx.hash,
    deployer: wallet.address,
    timestamp: new Date().toISOString(),
    network: "paseo",
    chainId: PASEO_CHAIN_ID.toString(),
    rpcUrl: RPC_URL,
    blockExplorer: `https://blockscout-passet-hub.parity-testnet.parity.io/address/${receipt?.contractAddress}`
  };

  writeFileSync(OUTPUT_PATH, JSON.stringify(deploymentInfo, null, 2));
  console.log(`Deployment info saved to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
