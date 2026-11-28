# SolQuote — Solana Pay Milestone & USDC Invoice Tool

Open-source, zero-backend invoice and on-chain settlement verifier built for Solana freelancers, grant recipients, and DAO contributors.

## Features
- **Solana Pay Transfer Request URI & SVG QR:** Encodes standard `solana:<recipient>?amount=...&spl-token=...&reference=...` URLs for **USDC (Mainnet-Beta & Devnet)** and **native SOL**.
- **Unique Reference Keys:** Generates a fresh 32-byte Base58 reference pubkey per invoice so payments can be verified independently without exposing your full wallet history.
- **Client-Side Settlement Verifier:** Validates `getSignaturesForAddress` and `getTransaction` (`maxSupportedTransactionVersion: 0`) against exact `BigInt` token/lamport deltas and recipient mint/owner matches, with support for custom CORS-enabled RPC URLs (e.g. Helius free tier).
- **Print-to-PDF & Shareable Client Links:** Clean A4 print stylesheet plus `#inv=...` URL hash sharing.

## Live Demo
- `https://minhtranbuild.github.io/solquote/`
