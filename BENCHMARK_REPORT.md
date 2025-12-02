# Bare Rust vs ink! Smart Contract Benchmark Report

**Contract:** Mixocracy (DJ Voting Platform)
**Date:** December 2, 2025
**Functions:** 25 public messages (identical interface)

---

## Executive Summary

| Metric | Bare Rust | ink! | Difference |
|--------|-----------|------|------------|
| **Binary Size** | 39,250 bytes | 34,671 bytes | ink! 12% smaller |
| **Total Lines** | 969 | 319 | ink! 3.0x less |
| **Non-Empty Lines** | 850 | 274 | ink! 3.1x less |
| **Total Functions** | 57 | 36 | ink! 37% fewer |
| **RISC-V Instructions** | 10,301 | 9,089 | ink! 12% fewer |
| **Build Time (clean)** | ~30s | ~200s | Bare Rust 7x faster |
| **Dependencies** | 37 crates | 749 crates | ink! 20x more |
| **Avg Write Gas** | ~366M | ~370M | ~1% difference |
| **Deployment Gas** | 39.0B | 34.8B | ink! 11% cheaper |

---

## 1. Code Metrics

*Measured using `wc -l` for total lines and `grep -cv '^[[:space:]]*$'` for non-empty lines.*

### 1.1 Lines of Code

| Metric | Bare Rust | ink! |
|--------|-----------|------|
| Total Lines | 969 | 319 |
| Non-Empty Lines | 850 | 274 |
| **Ratio** | **3.1x more** | **baseline** |

### 1.2 Function Breakdown

| Category | Bare Rust | ink! |
|----------|-----------|------|
| Public Messages | 25 | 25 |
| Storage Key Helpers | 14 | 0 |
| Storage Read/Write Helpers | 8 | 0 |
| Internal Helpers | 10 | 11 |
| **Total Functions** | **57** | **36** |

### 1.3 Boilerplate Analysis

| Boilerplate Type | Bare Rust | ink! |
|------------------|-----------|------|
| Function Dispatch | 363 lines | 0 (auto-generated) |
| Storage Key Functions | 14 functions | 0 (Mapping handles) |
| Selector Constants | 26 constants | 0 (auto-computed) |
| Memory Allocator | Manual (50KB) | Automatic |

**Boilerplate Ratio:** ~45% of bare Rust code is boilerplate that ink! generates automatically.

---

## 2. Binary Size & Compilation

*Binary sizes measured with `ls -la` on `.polkavm` files after `--release` build.*

### 2.1 Binary Output

| Contract | Size (bytes) | Size (KB) |
|----------|-------------|-----------|
| Bare Rust | 39,250 | 38.3 KB |
| ink! | 34,671 | 33.9 KB |
| **Difference** | **+4,579** | **+13%** |

**Finding:** ink! produces a smaller binary despite its higher-level abstractions.

### 2.2 Binary Optimization

*Pre-optimization measured before `--strip` (bare Rust) and from `pop build` output (ink!).*

| Stage | Bare Rust | ink! |
|-------|-----------|------|
| Pre-optimization | 47,849 bytes (46.7 KB) | 127,590 bytes (124.6 KB) |
| Final Binary | 39,250 bytes (38.3 KB) | 34,671 bytes (33.9 KB) |
| **Reduction** | **18%** | **73%** |

**Analysis:**
- Bare Rust uses `polkatool link --strip` which removes debug symbols (18% reduction)
- ink! applies aggressive PolkaVM optimization passes (73% reduction)
- ink! starts larger but optimizes down to a smaller final binary

### 2.3 RISC-V Disassembly

*Measured with `polkatool disassemble` on final `.polkavm` files.*

| Metric | Bare Rust | ink! |
|--------|-----------|------|
| Instructions | 10,301 | 9,089 |
| Code Size | 32,688 bytes | 29,319 bytes |
| RO Data | 1,004 bytes | 484 bytes |
| Stack Size | 8,192 bytes | 8,192 bytes |

**Analysis:** ink! generates 12% fewer instructions and uses 52% less read-only data.

### 2.4 Build Time (Clean Build)

*Measured with `time` after `cargo clean`. ink! built with `pop build --release --metadata solidity`.*

| Phase | Bare Rust | ink! |
|-------|-----------|------|
| Total Build Time | ~30s | ~200s |
| Ratio | **baseline** | **~7x slower** |

**Note:** ink! build includes metadata generation phase. Incremental builds are much faster.

### 2.5 Dependencies

*Counted with `grep -c '^\[\[package\]\]' Cargo.lock`.*

| Metric | Bare Rust | ink! |
|--------|-----------|------|
| Direct Dependencies | 4 | 3 |
| Total Crates (Cargo.lock) | **37** | **749** |
| Ratio | **baseline** | **20x more** |

**Bare Rust Direct Dependencies:**
- `polkavm-derive` - Export macros
- `simplealloc` - Memory allocator
- `ethabi` - ABI encoding
- `pallet-revive-uapi` - Host functions

**ink! Direct Dependencies:**
- `ink` - Full framework
- `scale` - Encoding
- `scale-info` - Metadata

---

## 3. Storage Implementation

### 3.1 Storage Key Strategy

**Bare Rust:**
```rust
// Manual 32-byte key construction with prefix bytes
const PREFIX_DJ: u8 = 1;
const PREFIX_SONG: u8 = 2;
// ... 14 prefixes total

fn get_dj_key(dj_address: &[u8; 20]) -> [u8; 32] {
    let mut key = [0u8; 32];
    key[0] = PREFIX_DJ;
    key[1..21].copy_from_slice(dj_address);
    key
}
```

**ink!:**
```rust
#[ink(storage)]
pub struct Mixocracy {
    is_dj: Mapping<Address, bool>,
    songs: Mapping<(Address, SongId), Vec<u8>>,
    // Automatic key derivation
}
```

| Aspect | Bare Rust | ink! |
|--------|-----------|------|
| Key Construction | Manual prefix+data | Automatic hashing |
| Collision Prevention | Developer responsibility | Framework guaranteed |
| Key Functions Needed | 14 | 0 |
| Storage Fields | 14 prefixes | 12 Mapping fields |

### 3.2 Storage Access Patterns

| Operation | Bare Rust | ink! |
|-----------|-----------|------|
| Read | `api::get_storage()` + manual deserialization | `mapping.get(key)` |
| Write | `api::set_storage()` + manual serialization | `mapping.insert(key, &value)` |
| Check Exists | Manual Option handling | `.is_some()` |

---

## 4. Function Dispatch

### 4.1 Selector Handling

**Bare Rust:**
```rust
// 26 manual selector constants
const SELECTOR_REGISTER_DJ: [u8; 4] = [0x19, 0xc2, 0x36, 0xc0];
const SELECTOR_ADD_SONG: [u8; 4] = [0x7f, 0x59, 0x0f, 0x5e];
// ...

fn dispatch(selector: [u8; 4], data: &[u8]) {
    match selector {
        SELECTOR_REGISTER_DJ => { /* decode, call, encode */ },
        SELECTOR_ADD_SONG => { /* decode, call, encode */ },
        // ... 26 match arms
    }
}
```

**ink!:**
```rust
#[ink(message)]
pub fn registerDj(&mut self, dj: Address) {
    // Selector auto-computed from function signature
}
```

| Aspect | Bare Rust | ink! |
|--------|-----------|------|
| Selector Definition | Manual hex constants | Auto-generated |
| Dispatch Logic | 363 lines match statement | Auto-generated |
| ABI Encoding | Manual ethabi calls | Automatic (SCALE or Sol) |
| Type Safety | Runtime panics | Compile-time checks |

### 4.2 Dispatch Code Volume

| Component | Bare Rust Lines |
|-----------|-----------------|
| Selector constants | 26 |
| Dispatch function | 363 |
| **Total dispatch overhead** | **389 lines (40%)** |

---

## 5. Serialization

| Aspect | Bare Rust | ink! |
|--------|-----------|------|
| **Format** | Solidity ABI (ethabi) | SCALE or Solidity ABI |
| **Implementation** | Manual encode/decode | Automatic |
| **Type Mapping** | Explicit Token conversion | Derive macros |

**Bare Rust Example:**
```rust
let decoded = decode(&[ParamType::Address, ParamType::Uint(256)], data)
    .expect("Failed to decode params");
let mut dj_address = [0u8; 20];
if let Token::Address(addr) = &decoded[0] {
    dj_address.copy_from_slice(&addr.0);
}
```

**ink! Example:**
```rust
pub fn vote(&mut self, dj: Address, song_id: SongId) {
    // Parameters automatically decoded
}
```

---

## 6. Memory Management

| Aspect | Bare Rust | ink! |
|--------|-----------|------|
| Allocator | SimpleAlloc (50KB fixed) | Framework-managed |
| Heap Size | Hardcoded limit | Dynamic |
| RW Data Section | 51,217 bytes reserved | 1,064,984 bytes reserved |
| OOM Behavior | Panic | Handled |
| Configuration | `SimpleAlloc<51200>` | None needed |

---

## 7. Developer Experience

### 7.1 Build Toolchain

| Aspect | Bare Rust | ink! |
|--------|-----------|------|
| Build Command | `cargo build` + `polkatool link` | `pop build` |
| Toolchain | Specific nightly required | Stable Rust |
| Output Files | `.polkavm` only | `.polkavm` + `.json` + `.abi` |
| Metadata | Manual ABI file | Auto-generated |

### 7.2 Testing Infrastructure

| Aspect | Bare Rust | ink! |
|--------|-----------|------|
| Unit Tests | Manual setup | `#[ink::test]` |
| E2E Tests | Custom scripts | `#[ink_e2e::test]` |
| Test Command | Custom | `pop test` |
| Mocking | Not built-in | Built-in |

---

## 8. Error Handling

**Bare Rust:**
```rust
assert!(is_owner(&origin), "NOT_OWNER");  // Panic with message
```

**ink!:**
```rust
assert_eq!(Self::env().caller(), self.owner, "NOT_OWNER");  // Same pattern
```

Both use panic-based error handling. ink! additionally supports `Result<T, E>` return types with proper ABI encoding.

---

## 9. Summary Comparison

| Category | Winner | Notes |
|----------|--------|-------|
| **Code Size** | ink! | 3x fewer lines |
| **Binary Size** | ink! | 11% smaller |
| **Instructions** | ink! | 12% fewer RISC-V instructions |
| **Build Time** | Bare Rust | 7x faster compilation |
| **Dependencies** | Bare Rust | 20x fewer crates |
| **Boilerplate** | ink! | ~45% of bare Rust is boilerplate |
| **Type Safety** | ink! | Compile-time vs runtime |
| **Testing** | ink! | Built-in framework |
| **Control** | Bare Rust | Full low-level access |
| **Learning Curve** | ink! | Familiar Rust patterns |
| **Gas Cost** | Tie | ~1% difference (operation dependent) |
| **Deployment Cost** | ink! | 11% cheaper deployment |

---

## 10. When to Use Each

### Use Bare Rust When:
- Maximum control over every byte
- Custom memory management requirements
- Non-standard ABI requirements
- Minimal dependency footprint critical
- Build time is critical (CI/CD)
- Learning low-level PolkaVM internals
- Extreme optimization scenarios

### Use ink! When:
- Rapid development needed
- Team familiarity with Rust/Solidity patterns
- Standard contract functionality
- Maintainability is priority
- Testing is important
- Stable toolchain preferred
- Auto-generated metadata required

---

## 11. Methodology

### Data Collection
| Metric | Command |
|--------|---------|
| Binary sizes | `ls -la *.polkavm` after release build |
| Pre-optimization | `polkatool link` without `--strip` (bare Rust), `pop build` output (ink!) |
| Line counts | `wc -l` (total), `grep -cv '^[[:space:]]*$'` (non-empty) |
| Function counts | `grep -c 'fn '` |
| RISC-V disassembly | `polkatool disassemble *.polkavm` |
| Build times | `time` after `cargo clean` |
| Dependencies | `grep -c '^\[\[package\]\]' Cargo.lock` |
| Gas costs | `receipt.gasUsed` from ethers.js transactions |

### Environment
- **Platform**: macOS Darwin 24.1.0 (Apple Silicon)
- **Rust**: nightly-2024-11-19 (bare Rust), stable (ink!)
- **ink! Version**: 6.0.0-beta.1
- **Pop CLI**: Latest

### Contracts
- Both implement identical 25-function public interface
- Same business logic (DJ voting platform)
- Both use Solidity ABI encoding for Ethereum compatibility

---

## 12. On-Chain Gas Benchmarks

*Gas measured via `receipt.gasUsed` from ethers.js v6 transactions on Paseo TestNet.*

Gas benchmarks were performed on **Paseo TestNet** (Chain ID: 420420422) using eth-rpc with both contracts deployed and interacted via Ethereum-style transactions.

### 12.1 Gas Comparison: Bare Rust vs ink!

| Function | Bare Rust Gas | ink! Gas | Difference | Winner |
|----------|---------------|----------|------------|--------|
| **registerDj** | 348,939,270 | 311,312,620 | -10.8% | ink! |
| **startSet** | 364,561,210 | 342,677,060 | -6.0% | ink! |
| **addSong (1st)** | 382,608,390 | 407,738,090 | +6.6% | Bare Rust |
| **addSong (2nd)** | 382,620,600 | 407,835,750 | +6.6% | Bare Rust |
| **vote** | 397,585,630 | 422,716,850 | +6.3% | Bare Rust |
| **setDjMetadata** | 383,306,510 | 408,436,210 | +6.6% | Bare Rust |
| **clearVotes** | 319,341,610 | 328,832,580 | +3.0% | Bare Rust |
| **stopSet** | 348,954,520 | 327,088,680 | -6.3% | ink! |

### 12.2 Summary Statistics

| Metric | Bare Rust | ink! |
|--------|-----------|------|
| **Total Gas (all ops)** | 2,927,917,740 | 2,956,637,840 |
| **Average per operation** | 365,989,718 | 369,579,730 |
| **Overall Difference** | **-1.0% cheaper** | baseline |
| **ink! wins** | 3 operations | registerDj, startSet, stopSet |
| **Bare Rust wins** | 5 operations | addSong x2, vote, setDjMetadata, clearVotes |

### 12.3 Analysis

**Key Findings:**

1. **State Management Operations**: ink! is 6-11% more gas-efficient for operations that primarily manage boolean/state flags (`registerDj`, `startSet`, `stopSet`)
2. **Data Storage Operations**: Bare Rust is 3-7% more gas-efficient for operations involving string/data storage (`addSong`, `setDjMetadata`, `vote`)
3. **Overall**: The difference is minimal (~1%) with Bare Rust having a slight edge across 8 operations

**Pattern Analysis:**
- ink! excels at simple state toggles (registering, starting/stopping sets)
- Bare Rust excels at complex data operations (strings, vote counting, metadata)

**Why the Results Differ from Instruction Count:**
- While ink! has 11% fewer RISC-V instructions, actual gas costs depend heavily on:
  - Storage access patterns (different key derivation strategies)
  - ABI encoding/decoding overhead
  - Host function usage patterns
- The manual storage key construction in Bare Rust is more efficient for string-heavy operations
- ink!'s automatic storage management adds overhead for complex data but optimizes state flags

### 12.4 Deployment Gas

| Contract | Deployment Gas | Contract Size |
|----------|----------------|---------------|
| Bare Rust | 39,001,995,780 | 38,840 bytes |
| ink! | 34,832,995,780 | 34,672 bytes |

### 12.5 Read Operations (Off-chain)

All read operations are executed off-chain and incur no gas cost:

| Function | Status |
|----------|--------|
| isDj | ✅ Working |
| getSongCount | ✅ Working |
| getSong | ✅ Working |
| getVotes | ✅ Working |
| getDjInfo | ✅ Working |

### 12.6 Reproducing the Benchmark

See [README.md](./README.md) for step-by-step instructions.

### 12.7 Benchmark Environment

- **Network**: Paseo TestNet (Chain ID: 420420422)
- **RPC**: https://testnet-passet-hub-eth-rpc.polkadot.io
- **Date**: December 2, 2025
- **Bare Rust Contract**: `0xcc1F6224b5146A189Cf171b5EeC4747A6Df8d5C7`
- **ink! Contract**: `0x4120C95dA45395D6F4F8C566B8085782e3943623`

---

## 13. Future Work

| Benchmark | Status | Notes |
|-----------|--------|-------|
| ~~Bare Rust Gas~~ | ✅ Complete | Deployed via eth-rpc |
| ~~Gas Comparison~~ | ✅ Complete | Side-by-side function comparison |
| Storage Scaling | Pending | Test with 100+ songs/votes |
| Concurrent Users | Pending | Multiple voters scenario |

---

*Report generated from Mixocracy contract implementations. Last updated: December 2, 2025*
