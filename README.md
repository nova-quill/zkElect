# zkElect

zkElect is a privacy-first on-chain election system that uses Zama FHEVM to keep votes encrypted while still allowing
on-chain tallying. Anyone can create an election with 2 to 4 options, voters submit encrypted choices, and results
remain hidden until the election ends. After the deadline, anyone can finalize the election and publish the decrypted
counts for public verification.

## Project Goals

- Provide a simple, open system to create and manage elections without relying on off-chain tallying.
- Protect voter privacy by keeping each ballot encrypted end-to-end.
- Ensure the final results are verifiable on-chain once the election is closed.
- Keep the UI approachable while enforcing cryptographic correctness under the hood.

## Problems Solved

- **Private voting on a public chain**: Votes never appear in clear on-chain before the reveal.
- **Trustless tallying**: Counts are accumulated using FHE operations without revealing each vote.
- **Open finalization**: Anyone can close the election after the end time, preventing a single admin bottleneck.
- **Auditable results**: Decrypted tallies are published on-chain with signature checks, giving verifiable outcomes.

## Key Advantages

- End-to-end encrypted voting with on-chain aggregation.
- Minimal trust assumptions: voting is private; results are verifiable.
- Straightforward election creation with a strict 2-4 candidate scope.
- Works with standard wallets through RainbowKit and Wagmi.
- Clear separation between encrypted state and publicly revealed results.

## Core Features

- **Create elections** with a name, 2-4 options, and a future end time.
- **Encrypted voting** using the Zama relayer to produce encrypted inputs.
- **Homomorphic tallying** directly on-chain with FHEVM.
- **Finalize after deadline** to make encrypted tallies publicly decryptable.
- **Publish results** using relayer-provided decryption proofs.

## User Flow

1. A user creates an election and sets an end time.
2. Voters submit an encrypted choice (index of the option).
3. The contract updates encrypted tallies without revealing votes.
4. After the end time, anyone finalizes the election.
5. Decrypted results are fetched from the relayer and published on-chain.

## Architecture Overview

- **Smart contract** (`EncryptedElection`) stores election metadata, encrypted tallies, and final public results.
- **Relayer service** provides encrypted inputs and decryption proofs for public results.
- **Frontend** encrypts votes via the relayer, submits writes with ethers, and reads state with viem.

## Tech Stack

- **Solidity + FHEVM**: Fully homomorphic encryption on-chain.
- **Hardhat + hardhat-deploy**: Compile, test, and deploy contracts.
- **TypeScript**: Tasks, tests, and tooling.
- **React + Vite**: Fast, modern frontend.
- **RainbowKit + Wagmi**: Wallet connection.
- **viem + ethers**: Reads with viem, writes with ethers.
- **Zama relayer SDK**: Encryption and public decryption proofs.

## Directory Structure

```
zkElect/
├── contracts/          # Solidity contracts
├── deploy/             # Hardhat deployment scripts
├── deployments/        # Network deployment artifacts and ABI
├── tasks/              # Hardhat tasks
├── test/               # Contract tests
├── frontend/           # React + Vite frontend
├── hardhat.config.ts   # Hardhat configuration
└── README.md           # Project documentation
```

## Contract Behavior (EncryptedElection)

- Elections require a non-empty name, 2-4 options, and a future end time.
- Each address can vote once per election.
- Votes are submitted as encrypted option indices.
- Tallies are updated with homomorphic operations and remain encrypted.
- Finalization marks encrypted tallies as publicly decryptable.
- Publishing results verifies relayer signatures and stores the clear counts on-chain.

## Frontend Notes

- ABI must be copied from `deployments/sepolia` into the frontend contract bindings.
- The frontend performs encrypted input creation via the relayer SDK.
- Reads use viem; writes use ethers to keep signing workflows consistent.

## Prerequisites

- **Node.js**: Version 20 or higher
- **npm**: Package manager
- **Private key**: Used for deploying to Sepolia

## Environment Variables

Create a `.env` file in the project root:

```
PRIVATE_KEY=your_sepolia_private_key
INFURA_API_KEY=your_infura_api_key
ETHERSCAN_API_KEY=optional_for_verification
```

The Hardhat configuration loads these variables via dotenv. Do not use mnemonic phrases for deployment.

## Local Development

Install dependencies and run the basic workflow:

```bash
npm install
npm run compile
npm run test
```

Optional local chain (for contract-level testing only):

```bash
npm run chain
npm run deploy:localhost
```

## Deploy to Sepolia

```bash
npm run deploy:sepolia
npm run verify:sepolia -- <CONTRACT_ADDRESS>
```

After deployment, copy the generated ABI from `deployments/sepolia` into the frontend.

## Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

To build a production bundle:

```bash
npm run build
```

## Using the App

- **Create an election**: enter a name, 2-4 options, and an end time.
- **Vote**: select an option; the vote is encrypted before submission.
- **Finalize**: after the end time, any user can finalize the election.
- **Publish results**: fetch decryption output from the relayer and persist it on-chain.
- **Read results**: once published, clear counts are visible to anyone.

## Troubleshooting and Gotchas

- End time must be in the future; past timestamps are rejected by the contract.
- Options are strictly limited to 2-4 entries.
- Results can be published only once per election.
- Public decryption requires the relayer response and proof bundle.

## Future Roadmap

- Multi-chain deployments beyond Sepolia.
- Richer election analytics and public audit views.
- Optional eligibility gating and allowlists per election.
- Improved UX for batching result publication flows.
- Additional contract optimizations for larger electorates.

## License

This project is licensed under the BSD-3-Clause-Clear License. See `LICENSE` for details.
