import { ethers } from "ethers";
import { readFileSync, writeFileSync } from "fs";
import path from "path";

const RPC_URL = "https://testnet-passet-hub-eth-rpc.polkadot.io";
const PRIVATE_KEY = process.env.PRIVATE_KEY || "";

// Contract addresses from deployment files
const BARE_RUST_DEPLOYMENT = path.join(__dirname, "mixocracy/mixocracy-contract/mixocracy_deployment_paseo.json");
const INK_DEPLOYMENT = path.join(__dirname, "mixocracy/mixocracy-contract-ink/deployment_paseo.json");

// ABIs
const BARE_RUST_ABI = path.join(__dirname, "mixocracy/mixocracy-contract/mixocracy_abi.json");
const INK_ABI = path.join(__dirname, "mixocracy/mixocracy-contract-ink/target/ink/mixocracy_contract_ink.abi");

interface GasResult {
  function: string;
  type: "write" | "read";
  bareRustGas: bigint | null;
  inkGas: bigint | null;
  bareRustTx?: string;
  inkTx?: string;
}

async function main() {
  if (!PRIVATE_KEY) throw new Error("PRIVATE_KEY env var is required");

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const wallet = new ethers.Wallet(PRIVATE_KEY, provider);

  console.log("=".repeat(70));
  console.log("  MIXOCRACY GAS BENCHMARK: Bare Rust vs ink!");
  console.log("=".repeat(70));
  console.log(`\nCaller: ${wallet.address}`);
  console.log(`Network: Paseo TestNet (Chain ID: 420420422)\n`);

  // Load deployments
  const bareRustDeployment = JSON.parse(readFileSync(BARE_RUST_DEPLOYMENT, "utf8"));
  const inkDeployment = JSON.parse(readFileSync(INK_DEPLOYMENT, "utf8"));

  console.log(`Bare Rust Contract: ${bareRustDeployment.address}`);
  console.log(`ink! Contract:      ${inkDeployment.address}\n`);

  // Load ABIs
  const bareRustAbi = JSON.parse(readFileSync(BARE_RUST_ABI, "utf8"));
  const inkAbi = JSON.parse(readFileSync(INK_ABI, "utf8"));

  // Create contract instances
  const bareRustContract = new ethers.Contract(bareRustDeployment.address, bareRustAbi, wallet);
  const inkContract = new ethers.Contract(inkDeployment.address, inkAbi, wallet);

  // Fee data for transactions
  const fee = await provider.getFeeData();
  const priorityFee = fee.maxPriorityFeePerGas ?? 1_000_000n;
  const maxFeePerGas = (fee.maxFeePerGas ?? fee.gasPrice ?? 1_000_000_000n) + priorityFee;

  const txOpts = { maxFeePerGas, maxPriorityFeePerGas: priorityFee };

  const results: GasResult[] = [];
  const dj = wallet.address;

  console.log("-".repeat(70));
  console.log("Running benchmark operations...\n");

  // Helper function to execute and measure gas
  async function measureWrite(
    name: string,
    bareRustCall: () => Promise<ethers.ContractTransactionResponse>,
    inkCall: () => Promise<ethers.ContractTransactionResponse>
  ): Promise<GasResult> {
    console.log(`📝 ${name}...`);

    let bareRustGas: bigint | null = null;
    let inkGas: bigint | null = null;
    let bareRustTx = "";
    let inkTx = "";

    try {
      const tx1 = await bareRustCall();
      const receipt1 = await tx1.wait();
      bareRustGas = receipt1?.gasUsed ?? null;
      bareRustTx = tx1.hash;
      console.log(`   Bare Rust: ${bareRustGas?.toString()} gas (${tx1.hash.slice(0, 10)}...)`);
    } catch (e: any) {
      console.log(`   Bare Rust: FAILED - ${e.message?.slice(0, 50)}`);
    }

    try {
      const tx2 = await inkCall();
      const receipt2 = await tx2.wait();
      inkGas = receipt2?.gasUsed ?? null;
      inkTx = tx2.hash;
      console.log(`   ink!:      ${inkGas?.toString()} gas (${tx2.hash.slice(0, 10)}...)`);
    } catch (e: any) {
      console.log(`   ink!:      FAILED - ${e.message?.slice(0, 50)}`);
    }

    return { function: name, type: "write", bareRustGas, inkGas, bareRustTx, inkTx };
  }

  // 1. registerDj
  results.push(await measureWrite(
    "registerDj",
    () => bareRustContract.registerDj(dj, txOpts),
    () => inkContract.registerDj(dj, txOpts)
  ));

  // 2. startSet
  results.push(await measureWrite(
    "startSet",
    () => bareRustContract.startSet(dj, txOpts),
    () => inkContract.startSet(dj, txOpts)
  ));

  // 3. addSong (first song)
  results.push(await measureWrite(
    "addSong (1st)",
    () => bareRustContract.addSong("Benchmark Song 1", txOpts),
    () => inkContract.addSong("Benchmark Song 1", txOpts)
  ));

  // 4. addSong (second song - to see if there's any difference)
  results.push(await measureWrite(
    "addSong (2nd)",
    () => bareRustContract.addSong("Benchmark Song 2", txOpts),
    () => inkContract.addSong("Benchmark Song 2", txOpts)
  ));

  // 5. vote (first vote)
  results.push(await measureWrite(
    "vote",
    () => bareRustContract.vote(dj, 0, txOpts),
    () => inkContract.vote(dj, 0, txOpts)
  ));

  // 6. setDjMetadata
  results.push(await measureWrite(
    "setDjMetadata",
    () => bareRustContract.setDjMetadata(dj, "DJ Benchmark Test", txOpts),
    () => inkContract.setDjMetadata(dj, "DJ Benchmark Test", txOpts)
  ));

  // 7. clearVotes
  results.push(await measureWrite(
    "clearVotes",
    () => bareRustContract.clearVotes(dj, 0, txOpts),
    () => inkContract.clearVotes(dj, 0, txOpts)
  ));

  // 8. stopSet
  results.push(await measureWrite(
    "stopSet",
    () => bareRustContract.stopSet(dj, txOpts),
    () => inkContract.stopSet(dj, txOpts)
  ));

  // Read operations (these are free but let's verify they work)
  console.log("\n📖 Verifying read operations...");

  try {
    const bareIsDj = await bareRustContract.isDj(dj);
    const inkIsDj = await inkContract.isDj(dj);
    console.log(`   isDj:          Bare Rust=${bareIsDj}, ink!=${inkIsDj}`);
  } catch (e) {
    console.log(`   isDj: FAILED`);
  }

  try {
    const bareSongCount = await bareRustContract.getSongCount(dj);
    const inkSongCount = await inkContract.getSongCount(dj);
    console.log(`   getSongCount:  Bare Rust=${bareSongCount}, ink!=${inkSongCount}`);
  } catch (e) {
    console.log(`   getSongCount: FAILED`);
  }

  try {
    const bareSong = await bareRustContract.getSong(dj, 0);
    const inkSong = await inkContract.getSong(dj, 0);
    console.log(`   getSong(0):    Bare Rust="${bareSong}", ink!="${inkSong}"`);
  } catch (e) {
    console.log(`   getSong: FAILED`);
  }

  try {
    const bareVotes = await bareRustContract.getVotes(dj, 0);
    const inkVotes = await inkContract.getVotes(dj, 0);
    console.log(`   getVotes(0):   Bare Rust=${bareVotes}, ink!=${inkVotes}`);
  } catch (e) {
    console.log(`   getVotes: FAILED`);
  }

  try {
    const bareInfo = await bareRustContract.getDjInfo(dj);
    const inkInfo = await inkContract.getDjInfo(dj);
    console.log(`   getDjInfo:     Bare Rust=(registered=${bareInfo[0]}, active=${bareInfo[1]})`);
    console.log(`                  ink!=(registered=${inkInfo[0]}, active=${inkInfo[1]})`);
  } catch (e) {
    console.log(`   getDjInfo: FAILED`);
  }

  // Print results table
  console.log("\n" + "=".repeat(70));
  console.log("  GAS BENCHMARK RESULTS");
  console.log("=".repeat(70));
  console.log("\n| Function | Type | Bare Rust Gas | ink! Gas | Difference |");
  console.log("|----------|------|---------------|----------|------------|");

  let totalBareRust = 0n;
  let totalInk = 0n;

  for (const r of results) {
    const bareStr = r.bareRustGas?.toString() ?? "N/A";
    const inkStr = r.inkGas?.toString() ?? "N/A";
    let diffStr = "N/A";

    if (r.bareRustGas && r.inkGas) {
      const diff = r.bareRustGas - r.inkGas;
      const pct = Number((diff * 100n) / r.inkGas);
      if (diff > 0) {
        diffStr = `ink! ${pct}% cheaper`;
      } else if (diff < 0) {
        diffStr = `Bare ${-pct}% cheaper`;
      } else {
        diffStr = "Equal";
      }
      totalBareRust += r.bareRustGas;
      totalInk += r.inkGas;
    }

    console.log(`| ${r.function.padEnd(14)} | ${r.type.padEnd(5)} | ${bareStr.padStart(13)} | ${inkStr.padStart(8)} | ${diffStr.padEnd(10)} |`);
  }

  console.log("|----------|------|---------------|----------|------------|");

  if (totalInk > 0n) {
    const diffPct = ((totalBareRust - totalInk) * 100n) / totalInk;
    console.log(`| **TOTAL**      | write | ${totalBareRust.toString().padStart(13)} | ${totalInk.toString().padStart(8)} | ${diffPct.toString()}% |`);
  }

  console.log("\n" + "=".repeat(70));
  console.log("  SUMMARY");
  console.log("=".repeat(70));
  console.log(`\nTotal Bare Rust Gas: ${totalBareRust.toString()}`);
  console.log(`Total ink! Gas:      ${totalInk.toString()}`);

  if (totalBareRust > totalInk && totalBareRust > 0n) {
    const savings = ((totalBareRust - totalInk) * 100n) / totalBareRust;
    console.log(`\n✅ ink! uses ${savings}% less gas overall`);
  } else if (totalInk > totalBareRust && totalInk > 0n) {
    const savings = ((totalInk - totalBareRust) * 100n) / totalInk;
    console.log(`\n✅ Bare Rust uses ${savings}% less gas overall`);
  } else {
    console.log(`\n⚖️ Both use the same amount of gas`);
  }

  // Save results to JSON
  const jsonResults = {
    timestamp: new Date().toISOString(),
    network: "paseo",
    bareRustContract: bareRustDeployment.address,
    inkContract: inkDeployment.address,
    caller: wallet.address,
    results: results.map(r => ({
      function: r.function,
      type: r.type,
      bareRustGas: r.bareRustGas?.toString() ?? null,
      inkGas: r.inkGas?.toString() ?? null,
      bareRustTx: r.bareRustTx,
      inkTx: r.inkTx
    })),
    totals: {
      bareRust: totalBareRust.toString(),
      ink: totalInk.toString()
    }
  };

  writeFileSync(
    path.join(__dirname, "benchmark_results.json"),
    JSON.stringify(jsonResults, null, 2)
  );
  console.log("\nResults saved to benchmark_results.json");

  // Output markdown table for the report
  console.log("\n\n### Markdown for BENCHMARK_REPORT.md:\n");
  console.log("| Function | Bare Rust Gas | ink! Gas | Winner |");
  console.log("|----------|---------------|----------|--------|");
  for (const r of results) {
    if (r.bareRustGas && r.inkGas) {
      const winner = r.bareRustGas < r.inkGas ? "Bare Rust" : r.inkGas < r.bareRustGas ? "ink!" : "Tie";
      console.log(`| ${r.function} | ${r.bareRustGas.toString()} | ${r.inkGas.toString()} | ${winner} |`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
